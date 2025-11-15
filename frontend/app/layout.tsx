import "./globals.css";
import type { ReactNode } from "react";
import { Providers } from "@/app/providers";
import { Navbar } from "@/components/Navbar";

export const metadata = {
  title: "RentChain - 房租支付上链凭证",
  description: "去中心化的房租支付与凭证系统"
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="bg-gradient-to-br from-gray-50 to-blue-50 text-gray-900 antialiased">
        <Providers>
          <div className="min-h-screen flex flex-col">
            <Navbar />
            <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
              {children}
            </main>
            <footer className="w-full bg-white border-t border-gray-200 py-6">
              <div className="max-w-7xl mx-auto px-4 text-center text-sm text-gray-600">
                <p>© 2024 RentChain - 基于 FHEVM 的去中心化租赁凭证系统</p>
              </div>
            </footer>
          </div>
        </Providers>
      </body>
    </html>
  );
}


