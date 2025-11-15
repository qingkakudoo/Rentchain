"use client";

import { useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import { useMetaMaskEthersSigner } from "@/hooks/metamask/useMetaMaskEthersSigner";
import { useFhevm } from "@/fhevm/useFhevm";
import { FhevmDecryptionSignature } from "@/fhevm/FhevmDecryptionSignature";
import { useInMemoryStorage } from "@/hooks/useInMemoryStorage";
import { uploadToPinata, uploadJSONToPinata } from "@/lib/pinata";

async function loadABIs() {
  const [lease, treasury, addrs] = await Promise.all([
    import("@/abi/LeaseRegistryABI").catch(() => ({ LeaseRegistryABI: { abi: [] } })),
    import("@/abi/RentTreasuryABI").catch(() => ({ RentTreasuryABI: { abi: [] } })),
    import("@/abi/DeployedAddresses").catch(() => ({ DeployedAddresses: {} }))
  ]);
  return { LeaseRegistryABI: lease.LeaseRegistryABI, RentTreasuryABI: treasury.RentTreasuryABI, DeployedAddresses: addrs.DeployedAddresses } as const;
}

export default function Home() {
  const { provider, chainId, isConnected, connect, ethersSigner, ethersReadonlyProvider, sameChain, sameSigner, initialMockChains } = useMetaMaskEthersSigner();
  const { instance: fhevmInstance, status: fhevmStatus } = useFhevm({ provider, chainId, initialMockChains, enabled: true });
  const { storage } = useInMemoryStorage();
  const [abis, setAbis] = useState<{ LeaseRegistryABI: any; RentTreasuryABI: any; DeployedAddresses: Record<string, any> } | null>(null);

  useEffect(() => { loadABIs().then(setAbis); }, []);

  const deployed = useMemo(() => {
    if (!abis) return undefined;
    const entry = abis.DeployedAddresses?.[String(chainId ?? "")] || undefined;
    return entry as { chainId: number; LeaseRegistry: `0x${string}`; RentTreasury: `0x${string}` } | undefined;
  }, [abis, chainId]);

  const [leaseForm, setLeaseForm] = useState({ tenant: "", rentAmount: "", token: "0x0000000000000000000000000000000000000000", periodSeconds: "720", startDate: "", endDate: "", leaseCID: "" });
  const [startLocal, setStartLocal] = useState<string>("");
  const [endLocal, setEndLocal] = useState<string>("");
  const [payForm, setPayForm] = useState({ leaseId: "", amount: "", receiptCID: "" });
  const [decryptForm, setDecryptForm] = useState({ receiptId: "" });
  const [message, setMessage] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [myLeasesLandlord, setMyLeasesLandlord] = useState<any[]>([]);
  const [myLeasesTenant, setMyLeasesTenant] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'landlord' | 'tenant'>('landlord');
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLease, setDetailLease] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const canUseContracts = Boolean(isConnected && deployed && ethersSigner && ethersReadonlyProvider);

  const fmtLocal = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  useEffect(() => {
    const now = new Date();
    const end = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    setStartLocal(fmtLocal(now));
    setEndLocal(fmtLocal(end));
    setLeaseForm((p) => ({ ...p, startDate: String(Math.floor(now.getTime() / 1000)), endDate: String(Math.floor(end.getTime() / 1000)) }));
  }, []);

  async function refreshMyLeases() {
    if (!abis || !deployed || !ethersSigner || !ethersReadonlyProvider) return;
    try {
      const leaseCtr = new ethers.Contract(deployed.LeaseRegistry, abis.LeaseRegistryABI.abi, ethersReadonlyProvider);
      const me = await ethersSigner.getAddress();
      let lList: any[] = [];
      let tList: any[] = [];

      const normalize = (id: bigint, raw: any) => {
        const landlord = String(raw?.landlord ?? raw?.[1] ?? "0x");
        const tenant = String(raw?.tenant ?? raw?.[2] ?? "0x");
        const leaseCID = String(raw?.leaseCID ?? raw?.[3] ?? "");
        const rentAmount = BigInt(raw?.rentAmount ?? raw?.[4] ?? 0n);
        const token = String(raw?.token ?? raw?.[5] ?? "0x0000000000000000000000000000000000000000");
        const periodSeconds = BigInt(raw?.periodSeconds ?? raw?.[6] ?? 0n);
        const startDate = BigInt(raw?.startDate ?? raw?.[7] ?? 0n);
        const endDate = BigInt(raw?.endDate ?? raw?.[8] ?? 0n);
        const active = Boolean(raw?.active ?? raw?.[9] ?? false);
        return { leaseId: id, landlord, tenant, leaseCID, rentAmount, token, periodSeconds, startDate, endDate, active };
      };

      if (typeof leaseCtr.getLeaseIdsByLandlord === 'function' && typeof leaseCtr.getLeaseIdsByTenant === 'function') {
        const idsL: bigint[] = await leaseCtr.getLeaseIdsByLandlord(me);
        const idsT: bigint[] = await leaseCtr.getLeaseIdsByTenant(me);
        const toLease = async (id: bigint) => normalize(id, await leaseCtr.getLease(id));
        lList = await Promise.all(idsL.map(toLease));
        tList = await Promise.all(idsT.map(toLease));
      } else {
        // Fallback: scan from nextLeaseId (works with older ABI)
        const total: bigint = await leaseCtr.nextLeaseId();
        const count = Number(total > 1n ? total - 1n : 0n);
        const ids = Array.from({ length: count }, (_, i) => BigInt(i + 1));
        const leases = await Promise.all(ids.map(async (id) => normalize(id, await leaseCtr.getLease(id))));
        lList = leases.filter((l) => l.landlord.toLowerCase() === me.toLowerCase());
        tList = leases.filter((l) => l.tenant.toLowerCase() === me.toLowerCase());
      }

      setMyLeasesLandlord(lList);
      setMyLeasesTenant(tList);
    } catch (e) {
      setMessage(`❌ 获取“我的租约”失败：${(e as any)?.message || e}`);
    }
  }

  useEffect(() => { refreshMyLeases(); }, [abis, deployed, ethersSigner]);

  function openLeaseDetail(l: any) {
    setDetailLease(l);
    setDetailOpen(true);
  }

  function shorten(addr: string) {
    if (!addr) return '';
    return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
  }

  async function openLeaseDetailFromChain(leaseId: bigint | number | string) {
    try {
      setDetailOpen(false);
      setDetailLease(null);
      setDetailLoading(true);
      if (!abis || !deployed || !ethersReadonlyProvider) return;

      // Wallet signature before calling contract
      try {
        if (ethersSigner) {
          const ts = Math.floor(Date.now() / 1000);
          const msg = `Authorize viewing lease details\nleaseId=${String(leaseId)}\ntimestamp=${ts}`;
          await ethersSigner.signMessage(msg);
        }
      } catch (err: any) {
        setMessage(`❌ 已取消钱包签名：${err?.message || err}`);
        return;
      }
      const leaseCtr = new ethers.Contract(deployed.LeaseRegistry, abis.LeaseRegistryABI.abi, ethersReadonlyProvider);
      const id = typeof leaseId === 'bigint' ? leaseId : BigInt(leaseId);
      const raw = await leaseCtr.getLease(id);
      const landlord = String(raw?.landlord ?? raw?.[1] ?? "0x");
      const tenant = String(raw?.tenant ?? raw?.[2] ?? "0x");
      const leaseCID = String(raw?.leaseCID ?? raw?.[3] ?? "");
      const rentAmount = BigInt(raw?.rentAmount ?? raw?.[4] ?? 0n);
      const token = String(raw?.token ?? raw?.[5] ?? "0x0000000000000000000000000000000000000000");
      const periodSeconds = BigInt(raw?.periodSeconds ?? raw?.[6] ?? 0n);
      const startDate = BigInt(raw?.startDate ?? raw?.[7] ?? 0n);
      const endDate = BigInt(raw?.endDate ?? raw?.[8] ?? 0n);
      const active = Boolean(raw?.active ?? raw?.[9] ?? false);
      setDetailLease({ leaseId: id, landlord, tenant, leaseCID, rentAmount, token, periodSeconds, startDate, endDate, active });
      setDetailOpen(true);
    } catch (e: any) {
      setMessage(`❌ 读取链上租约详情失败：${e.message || e}`);
    }
    finally {
      setDetailLoading(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setUploading(true);
    setUploadedFile(file);
    try {
      setMessage("📤 正在上传文件到 IPFS...");
      
      // 创建租约元数据 JSON
      const metadata = {
        name: file.name,
        type: file.type,
        size: file.size,
        uploadedAt: new Date().toISOString(),
        landlord: ethersSigner?.address || "unknown",
        tenant: leaseForm.tenant,
        rentAmount: leaseForm.rentAmount,
      };
      
      const cid = await uploadJSONToPinata(metadata, `lease-metadata-${Date.now()}`);
      setLeaseForm({ ...leaseForm, leaseCID: cid });
      setMessage(`✅ 文件已上传到 IPFS！CID: ${cid}`);
    } catch (error: any) {
      setMessage(`❌ 上传失败: ${error.message}`);
    } finally {
      setUploading(false);
    }
  }

  function validateLeaseInputs(): string | null {
    if (!deployed || !ethersSigner) return "请先连接钱包并确保合约可用";
    if (!ethers.isAddress(leaseForm.tenant)) return "租客钱包地址无效";
    try {
      const amount = ethers.parseUnits(leaseForm.rentAmount || "0", 18);
      if (amount <= 0n) return "租金金额必须大于 0";
    } catch {
      return "租金金额格式不正确";
    }
    const periodMin = parseInt(leaseForm.periodSeconds || "0");
    if (!Number.isFinite(periodMin) || periodMin <= 0) return "支付周期（分钟）必须大于 0";
    const start = Number(leaseForm.startDate || 0);
    const end = Number(leaseForm.endDate || 0);
    if (!start || !end) return "请选择开始与结束时间";
    if (end <= start) return "结束时间必须晚于开始时间";
    if (!leaseForm.leaseCID) return "请先上传租约元数据文件（IPFS）";
    return null;
  }

  async function createLease() {
    if (!canUseContracts || !abis) return;
    const err = validateLeaseInputs();
    if (err) { setMessage(`❌ ${err}`); return; }
    setLoading(true);
    try {
      const leaseCtr = new ethers.Contract(deployed!.LeaseRegistry, abis.LeaseRegistryABI.abi, ethersSigner!);
      setMessage("⏳ 正在创建租约交易...");
      const tx = await leaseCtr.createLease(
        leaseForm.tenant,
        leaseForm.leaseCID,
        ethers.parseUnits(leaseForm.rentAmount || "0", 18),
        leaseForm.token,
        BigInt((parseInt(leaseForm.periodSeconds || "0") * 60).toString()),
        BigInt(leaseForm.startDate || "0"),
        BigInt(leaseForm.endDate || "0")
      );
      setMessage("⏳ 等待交易确认...");
      await tx.wait();
      setMessage(`✅ 租约创建成功！交易哈希: ${tx.hash.slice(0, 10)}...`);
      await refreshMyLeases();
    } catch (e: any) {
      setMessage(`❌ 创建失败: ${e.message || e}`);
    } finally {
      setLoading(false);
    }
  }

  async function payRent() {
    if (!canUseContracts || !abis || !fhevmInstance) return;
    setLoading(true);
    try {
      const treasuryCtr = new ethers.Contract(deployed!.RentTreasury, abis.RentTreasuryABI.abi, ethersSigner!);
      const leaseId = BigInt(payForm.leaseId);
      const amount = ethers.parseUnits(payForm.amount || "0", 18);
      
      setMessage("🔐 正在加密支付金额（FHE）...");
      const input = fhevmInstance.createEncryptedInput(deployed!.RentTreasury, ethersSigner!.address);
      input.add64(amount);
      const enc = await input.encrypt();
      
      setMessage("⏳ 发起支付交易...");
      const tx = await treasuryCtr.payRent(leaseId, enc.handles[0], enc.inputProof, payForm.receiptCID, { value: amount });
      setMessage("⏳ 等待交易确认...");
      await tx.wait();
      setMessage(`✅ 支付成功！交易哈希: ${tx.hash.slice(0, 10)}...`);
    } catch (e: any) {
      setMessage(`❌ 支付失败: ${e.message || e}`);
    } finally {
      setLoading(false);
    }
  }

  async function decryptReceiptAmount() {
    if (!canUseContracts || !abis || !fhevmInstance || !ethersSigner) return;
    setLoading(true);
    try {
      const treasuryRead = new ethers.Contract(deployed!.RentTreasury, abis.RentTreasuryABI.abi, ethersReadonlyProvider!);
      setMessage("🔍 正在获取加密金额句柄...");
      const handle = await treasuryRead.getEncryptedAmount(BigInt(decryptForm.receiptId));
      
      setMessage("🔐 正在生成解密签名...");
      const sig = await FhevmDecryptionSignature.loadOrSign(fhevmInstance, [deployed!.RentTreasury], ethersSigner, storage);
      if (!sig) { setMessage("❌ 无法生成解密签名"); setLoading(false); return; }
      
      setMessage("🔓 正在解密金额...");
      const res = await fhevmInstance.userDecrypt(
        [{ handle, contractAddress: deployed!.RentTreasury }],
        sig.privateKey, sig.publicKey, sig.signature,
        sig.contractAddresses, sig.userAddress, sig.startTimestamp, sig.durationDays
      ) as Record<string, bigint>;
      const plain = res[String(handle)];
      setMessage(`✅ 解密成功！明文金额: ${ethers.formatEther(plain)} ETH`);
    } catch (e: any) {
      setMessage(`❌ 解密失败: ${e.message || e}`);
    } finally {
      setLoading(false);
    }
  }

  // Decrypt latest receipt amount for a given lease card
  async function decryptLatestForLease(leaseId: bigint | number | string) {
    if (!canUseContracts || !abis || !fhevmInstance || !ethersSigner) { setMessage("❌ 请先连接钱包并确保 FHEVM 就绪"); return; }
    setLoading(true);
    try {
      const treasuryRead = new ethers.Contract(deployed!.RentTreasury, abis.RentTreasuryABI.abi, ethersReadonlyProvider!);
      setMessage("🔍 正在获取该租约的最新收据...");
      const list: any[] = await treasuryRead.getReceiptsByLease(BigInt(leaseId));
      if (!list || list.length === 0) { setMessage("❌ 暂无可解密的收据"); setLoading(false); return; }
      const latest = list.reduce((a: any, b: any) => (BigInt(a.timestamp ?? a[6] ?? 0n) > BigInt(b.timestamp ?? b[6] ?? 0n) ? a : b));
      const rid: bigint = BigInt(latest?.receiptId ?? latest?.[0]);
      const handle = await treasuryRead.getEncryptedAmount(rid);

      setMessage("🔐 正在生成解密签名...");
      const sig = await FhevmDecryptionSignature.loadOrSign(fhevmInstance, [deployed!.RentTreasury], ethersSigner, storage);
      if (!sig) { setMessage("❌ 无法生成解密签名"); setLoading(false); return; }

      setMessage("🔓 正在解密金额...");
      const res = await fhevmInstance.userDecrypt(
        [{ handle, contractAddress: deployed!.RentTreasury }],
        sig.privateKey, sig.publicKey, sig.signature,
        sig.contractAddresses, sig.userAddress, sig.startTimestamp, sig.durationDays
      ) as Record<string, bigint>;
      const plain = res[String(handle)];
      setMessage(`✅ 解密成功（收据 ${String(rid)}）：${ethers.formatEther(plain)} ETH`);
    } catch (e: any) {
      setMessage(`❌ 解密失败: ${e.message || e}`);
    } finally {
      setLoading(false);
    }
  }

  if (!isConnected) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-6">
        <div className="text-center space-y-4">
          <div className="w-24 h-24 mx-auto bg-gradient-to-br from-primary to-blue-600 rounded-3xl flex items-center justify-center shadow-2xl">
            <svg className="w-12 h-12 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h2 className="text-3xl font-bold text-gray-900">欢迎来到 RentChain</h2>
          <p className="text-gray-600 max-w-md">基于 FHEVM 的去中心化房租支付与凭证系统，使用加密技术保护您的隐私</p>
        </div>
        <button className="btn-accent text-lg px-8 py-4" onClick={connect}>
          <span className="flex items-center space-x-2">
            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
              <path d="M21 18v1a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h14a2 2 0 012 2v1M9 12h12m-3-3l3 3-3 3" />
            </svg>
            <span>连接 MetaMask 钱包</span>
          </span>
        </button>
      </div>
    );
  }

  if (!deployed) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="card max-w-md text-center space-y-4">
          <div className="w-16 h-16 mx-auto bg-amber-100 rounded-full flex items-center justify-center">
            <svg className="w-8 h-8 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h3 className="text-xl font-bold text-gray-900">合约未部署</h3>
          <p className="text-gray-600">当前网络（链 ID: {chainId}）上未部署 RentChain 合约。请切换到 Sepolia 测试网或本地开发网。</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600 font-semibold">FHEVM 状态</p>
              <p className="text-2xl font-bold text-gray-900 mt-1">{fhevmStatus === "ready" ? "已就绪" : "加载中"}</p>
            </div>
            <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${fhevmStatus === "ready" ? "bg-green-100" : "bg-gray-100"}`}>
              <div className={`w-3 h-3 rounded-full ${fhevmStatus === "ready" ? "bg-green-500 animate-pulse" : "bg-gray-400"}`}></div>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600 font-semibold">租约合约</p>
              <p className="text-xs font-mono text-gray-900 mt-1">{deployed.LeaseRegistry.slice(0, 10)}...</p>
            </div>
            <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center">
              <svg className="w-6 h-6 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600 font-semibold">支付合约</p>
              <p className="text-xs font-mono text-gray-900 mt-1">{deployed.RentTreasury.slice(0, 10)}...</p>
            </div>
            <div className="w-12 h-12 bg-accent/10 rounded-xl flex items-center justify-center">
              <svg className="w-6 h-6 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Main Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Create Lease */}
        <div className="card">
          <h2 className="section-title flex items-center space-x-2">
            <svg className="w-7 h-7 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            <span>创建租约</span>
          </h2>
          <div className="space-y-4">
            <div>
              <label className="label">租客钱包地址</label>
              <input className="input-field" placeholder="0x..." value={leaseForm.tenant} onChange={(e) => setLeaseForm({ ...leaseForm, tenant: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">租金金额（ETH）</label>
                <input className="input-field" type="number" step="0.001" placeholder="0.1" value={leaseForm.rentAmount} onChange={(e) => setLeaseForm({ ...leaseForm, rentAmount: e.target.value })} />
              </div>
              <div>
                <label className="label">支付周期（分钟）</label>
                <input className="input-field" type="number" placeholder="720" value={leaseForm.periodSeconds} onChange={(e) => setLeaseForm({ ...leaseForm, periodSeconds: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">开始时间</label>
                <input className="input-field" type="datetime-local" value={startLocal} onChange={(e) => { setStartLocal(e.target.value); const ts = Math.floor(new Date(e.target.value).getTime() / 1000); setLeaseForm({ ...leaseForm, startDate: String(ts) }); }} />
              </div>
              <div>
                <label className="label">结束时间</label>
                <input className="input-field" type="datetime-local" value={endLocal} onChange={(e) => { setEndLocal(e.target.value); const ts = Math.floor(new Date(e.target.value).getTime() / 1000); setLeaseForm({ ...leaseForm, endDate: String(ts) }); }} />
              </div>
            </div>
            <div>
              <label className="label">租约元数据文件（上传到 IPFS）</label>
              <div className="space-y-3">
                <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-gray-300 rounded-xl cursor-pointer hover:border-primary hover:bg-blue-50/50 transition-all">
                  <div className="flex flex-col items-center justify-center space-y-2">
                    <svg className="w-10 h-10 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                    </svg>
                    {uploadedFile ? (
                      <div className="text-center">
                        <p className="text-sm font-semibold text-gray-700">{uploadedFile.name}</p>
                        <p className="text-xs text-gray-500">{(uploadedFile.size / 1024).toFixed(2)} KB</p>
                      </div>
                    ) : (
                      <div className="text-center">
                        <p className="text-sm font-semibold text-gray-600">点击上传文件</p>
                        <p className="text-xs text-gray-500">支持 PDF、图片、JSON 等</p>
                      </div>
                    )}
                  </div>
                  <input type="file" className="hidden" onChange={handleFileUpload} disabled={uploading} accept=".pdf,.jpg,.jpeg,.png,.json,.txt" />
                </label>
                {leaseForm.leaseCID && (
                  <div className="bg-green-50 border border-green-200 rounded-xl p-3">
                    <p className="text-xs text-green-800 font-semibold mb-1">✅ IPFS CID:</p>
                    <p className="text-xs font-mono text-green-900 break-all">{leaseForm.leaseCID}</p>
                  </div>
                )}
              </div>
            </div>
            <button className="btn-primary w-full" onClick={createLease} disabled={!canUseContracts || loading || uploading}>
              {loading ? "处理中..." : uploading ? "上传中..." : "创建租约"}
            </button>
          </div>
        </div>

        {/* Pay Rent */}
        <div className="card">
          <h2 className="section-title flex items-center space-x-2">
            <svg className="w-7 h-7 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>支付租金（FHE 加密）</span>
          </h2>
          <div className="space-y-4">
            <div>
              <label className="label">租约 ID</label>
              <input className="input-field" type="number" placeholder="1" value={payForm.leaseId} onChange={(e) => setPayForm({ ...payForm, leaseId: e.target.value })} />
            </div>
            <div>
              <label className="label">支付金额（ETH）</label>
              <input className="input-field" type="number" step="0.001" placeholder="0.1" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
            </div>
            <div>
              <label className="label">收据 CID（可选）</label>
              <input className="input-field" placeholder="Qm..." value={payForm.receiptCID} onChange={(e) => setPayForm({ ...payForm, receiptCID: e.target.value })} />
            </div>
            <button className="btn-accent w-full" onClick={payRent} disabled={!canUseContracts || fhevmStatus !== "ready" || loading}>
              {loading ? "处理中..." : "加密并支付"}
            </button>
            <p className="text-xs text-gray-500 text-center">💡 金额将使用 FHE 加密后上链</p>
          </div>
        </div>
      </div>

      {/* My Leases */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="section-title">我的租约</h2>
          <div className="bg-gray-100 rounded-xl p-1">
            <button className={`px-4 py-2 rounded-lg text-sm font-semibold ${activeTab==='landlord' ? 'bg-white shadow': ''}`} onClick={() => setActiveTab('landlord')}>我是房东</button>
            <button className={`px-4 py-2 rounded-lg text-sm font-semibold ${activeTab==='tenant' ? 'bg-white shadow': ''}`} onClick={() => setActiveTab('tenant')}>我是租客</button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(activeTab==='landlord' ? myLeasesLandlord : myLeasesTenant).length === 0 && (
            <div className="col-span-full text-center text-gray-500 py-8">暂无与您相关的租约</div>
          )}
          {(activeTab==='landlord' ? myLeasesLandlord : myLeasesTenant).map((l, idx) => (
            <div key={idx} className="rounded-xl border border-gray-200 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-500">租约 ID</p>
                  <p className="font-mono text-sm">{String(l.leaseId)}</p>
                </div>
                <span className={`badge ${l.active ? 'badge-success' : 'badge-warning'}`}>{l.active ? '进行中' : '已终止'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 mt-3 text-sm text-gray-700">
                <div>
                  <p>租金</p>
                  <p className="font-mono">{ethers.formatEther(l.rentAmount || 0n)} ETH</p>
                </div>
                <div>
                  <p>周期</p>
                  <p className="font-mono">{Number(l.periodSeconds || 0n)/60} 分钟</p>
                </div>
                <div>
                  <p>开始</p>
                  <p className="font-mono">{new Date(Number(l.startDate||0n)*1000).toLocaleString()}</p>
                </div>
                <div>
                  <p>结束</p>
                  <p className="font-mono">{new Date(Number(l.endDate||0n)*1000).toLocaleString()}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 mt-4">
                {activeTab==='tenant' && l.active && (
                  <button className="btn-accent" onClick={() => { setPayForm({ ...payForm, leaseId: String(l.leaseId), amount: ethers.formatEther(l.rentAmount || 0n) }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>去支付</button>
                )}
                <button className="btn-primary" disabled={loading || fhevmStatus !== "ready"} onClick={() => decryptLatestForLease(l.leaseId)}>解密金额</button>
                <button className="btn-primary" disabled={detailLoading} onClick={() => openLeaseDetailFromChain(l.leaseId)}>查看详情</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Detail Modal */}
      {detailOpen && detailLease && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDetailOpen(false)}></div>
          <div className="relative bg-white rounded-2xl shadow-2xl w-[90%] max-w-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold">租约详情</h3>
              <button onClick={() => setDetailOpen(false)} className="rounded-full w-8 h-8 flex items-center justify-center bg-gray-100 hover:bg-gray-200">✕</button>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-gray-500">租约 ID</p>
                <p className="font-mono">{String(detailLease.leaseId)}</p>
              </div>
              <div>
                <p className="text-gray-500">状态</p>
                <p className="font-semibold">{detailLease.active ? '进行中' : '已终止'}</p>
              </div>
              <div>
                <p className="text-gray-500">房东</p>
                <p className="font-mono">{shorten(detailLease.landlord)}</p>
              </div>
              <div>
                <p className="text-gray-500">租客</p>
                <p className="font-mono">{shorten(detailLease.tenant)}</p>
              </div>
              <div>
                <p className="text-gray-500">租金</p>
                <p className="font-mono">{ethers.formatEther(detailLease.rentAmount || 0n)} ETH</p>
              </div>
              <div>
                <p className="text-gray-500">币种</p>
                <p className="font-mono">{String(detailLease.token) === '0x0000000000000000000000000000000000000000' ? 'ETH' : shorten(detailLease.token)}</p>
              </div>
              <div>
                <p className="text-gray-500">支付周期</p>
                <p className="font-mono">{Number(detailLease.periodSeconds || 0n) / 60} 分钟</p>
              </div>
              <div>
                <p className="text-gray-500">租约 CID</p>
                <p className="font-mono break-all">{detailLease.leaseCID || '-'}</p>
              </div>
              <div>
                <p className="text-gray-500">开始时间</p>
                <p className="font-mono">{new Date(Number(detailLease.startDate||0n)*1000).toLocaleString()}</p>
              </div>
              <div>
                <p className="text-gray-500">结束时间</p>
                <p className="font-mono">{new Date(Number(detailLease.endDate||0n)*1000).toLocaleString()}</p>
              </div>
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              {detailLease.leaseCID && (
                <a className="btn-primary" href={`https://ipfs.io/ipfs/${detailLease.leaseCID}`} target="_blank" rel="noreferrer">在 IPFS 打开</a>
              )}
              <button className="btn-accent" onClick={() => setDetailOpen(false)}>关闭</button>
            </div>
          </div>
        </div>
      )}

      {/* chain-loading overlay (no modal until fetched) */}
      {detailLoading && !detailOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/30"></div>
          <div className="relative bg-white rounded-xl shadow-xl px-6 py-4 text-sm text-gray-700">
            <div className="flex items-center gap-3">
              <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
              <span>正在从链上读取租约详情...</span>
            </div>
          </div>
        </div>
      )}

      {/* Decrypt Tool */}
      <div className="card">
        <h2 className="section-title flex items-center space-x-2">
          <svg className="w-7 h-7 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
          </svg>
          <span>解密收据金额</span>
        </h2>
        <div className="flex flex-col sm:flex-row items-end gap-4">
          <div className="flex-1 w-full">
            <label className="label">收据 ID</label>
            <input className="input-field" type="number" placeholder="1" value={decryptForm.receiptId} onChange={(e) => setDecryptForm({ receiptId: e.target.value })} />
          </div>
          <button className="btn-primary sm:w-auto w-full" onClick={decryptReceiptAmount} disabled={fhevmStatus !== "ready" || loading || !decryptForm.receiptId}>
            {loading ? "解密中..." : "解密"}
          </button>
        </div>
      </div>

      {/* Status Message */}
      {message && (
        <div className={`card ${message.startsWith("✅") ? "bg-green-50 border-green-200" : message.startsWith("❌") ? "bg-red-50 border-red-200" : "bg-blue-50 border-blue-200"}`}>
          <div className="flex items-start space-x-3">
            <div className="flex-shrink-0 mt-0.5">
              {message.startsWith("✅") ? (
                <div className="w-5 h-5 bg-green-500 rounded-full flex items-center justify-center">
                  <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                </div>
              ) : message.startsWith("❌") ? (
                <div className="w-5 h-5 bg-red-500 rounded-full flex items-center justify-center">
                  <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                  </svg>
                </div>
              ) : (
                <div className="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
              )}
            </div>
            <p className="text-sm text-gray-800 font-medium flex-1 break-all">{message}</p>
          </div>
        </div>
      )}
    </div>
  );
}
