import { ethers } from "hardhat";
import { promises as fs } from "fs";
import path from "path";

async function main() {
  const [signer] = await ethers.getSigners();
  const net = await ethers.provider.getNetwork();
  const deployPath = path.join(__dirname, "..", "deployments", `${net.chainId}.json`);
  const json = JSON.parse(await fs.readFile(deployPath, "utf8"));
  const treasuryAddr = json.RentTreasury as `0x${string}`;
  console.log(`Network: ${net.chainId}, signer: ${signer.address}`);
  console.log(`RentTreasury: ${treasuryAddr}`);
  const abi = [
    "function bypassFheVerify() view returns (bool)",
    "function setBypassFheVerify(bool v) external",
  ];
  const ctr = new ethers.Contract(treasuryAddr, abi, signer);
  const before = await ctr.bypassFheVerify();
  console.log(`Before bypassFheVerify = ${before}`);
  if (before) {
    const tx = await ctr.setBypassFheVerify(false);
    console.log(`Tx sent: ${tx.hash}`);
    await tx.wait();
  }
  const after = await ctr.bypassFheVerify();
  console.log(`After bypassFheVerify = ${after}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});


