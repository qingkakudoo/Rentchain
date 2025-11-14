import { ethers, network } from "hardhat";
import { promises as fs } from "fs";
import path from "path";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log(`Deployer: ${deployer.address}`);
  const net = await ethers.provider.getNetwork();
  console.log(`Network: ${net.name} (${net.chainId})`);

  const LeaseRegistry = await ethers.getContractFactory("LeaseRegistry");
  const leaseRegistry = await LeaseRegistry.deploy();
  await leaseRegistry.waitForDeployment();
  const leaseRegistryAddress = await leaseRegistry.getAddress();
  console.log(`LeaseRegistry: ${leaseRegistryAddress}`);

  const RentTreasury = await ethers.getContractFactory("RentTreasury");
  const rentTreasury = await RentTreasury.deploy(leaseRegistryAddress);
  await rentTreasury.waitForDeployment();
  const rentTreasuryAddress = await rentTreasury.getAddress();
  console.log(`RentTreasury: ${rentTreasuryAddress}`);

  const outDir = path.join(__dirname, "..", "deployments");
  await fs.mkdir(outDir, { recursive: true });
  const outPath = path.join(outDir, `${net.chainId}.json`);
  await fs.writeFile(
    outPath,
    JSON.stringify(
      {
        chainId: Number(net.chainId),
        network: network.name,
        LeaseRegistry: leaseRegistryAddress,
        RentTreasury: rentTreasuryAddress
      },
      null,
      2
    )
  );
  console.log(`Wrote ${outPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});


