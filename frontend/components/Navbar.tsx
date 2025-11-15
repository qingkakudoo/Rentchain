"use client";

import { useMetaMaskEthersSigner } from "@/hooks/metamask/useMetaMaskEthersSigner";

export function Navbar() {
  const { isConnected, connect, chainId, accounts } = useMetaMaskEthersSigner();

  const formatAddress = (addr: string) => {
    return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
  };

  const getNetworkName = (id: number | undefined) => {
    if (!id) return "未知";
    const names: Record<number, string> = {
      1: "以太坊主网",
      11155111: "Sepolia 测试网",
      31337: "本地开发网"
    };
    return names[id] || `链 ${id}`;
  };

  return (
    <nav className="w-full bg-primary shadow-xl sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-accent rounded-xl flex items-center justify-center shadow-lg">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
            </div>
            <div>
              <h1 className="text-white text-xl font-bold tracking-tight">RentChain</h1>
              <p className="text-blue-200 text-xs">房租支付上链凭证</p>
            </div>
          </div>

          {/* Wallet Connection */}
          <div className="flex items-center space-x-4">
            {isConnected && chainId && (
              <div className="hidden sm:flex items-center space-x-2 bg-white/10 backdrop-blur-sm px-4 py-2 rounded-xl">
                <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></div>
                <span className="text-white text-sm font-medium">{getNetworkName(chainId)}</span>
              </div>
            )}
            
            {isConnected && accounts && accounts[0] ? (
              <div className="bg-white/10 backdrop-blur-sm px-4 py-2 rounded-xl flex items-center space-x-2">
                <div className="w-8 h-8 bg-gradient-to-br from-accent to-amber-500 rounded-lg flex items-center justify-center text-white font-bold text-xs">
                  {accounts[0].slice(2, 4).toUpperCase()}
                </div>
                <span className="text-white font-mono text-sm hidden sm:inline">
                  {formatAddress(accounts[0])}
                </span>
              </div>
            ) : (
              <button
                onClick={connect}
                className="bg-accent hover:bg-accent/90 text-white px-6 py-2.5 rounded-xl font-semibold shadow-lg hover:shadow-xl transition-all hover:scale-105 active:scale-95"
              >
                <span className="flex items-center space-x-2">
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M21 18v1a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h14a2 2 0 012 2v1M9 12h12m-3-3l3 3-3 3" />
                  </svg>
                  <span>连接钱包</span>
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}

