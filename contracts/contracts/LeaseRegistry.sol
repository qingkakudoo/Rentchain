// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

contract LeaseRegistry is ZamaEthereumConfig {
    struct Lease {
        uint256 leaseId;
        address landlord;
        address tenant;
        string leaseCID;       // IPFS metadata
        uint256 rentAmount;    // in token decimals
        address token;         // address(0) for ETH
        uint256 periodSeconds; // payment period in seconds
        uint256 startDate;     // unix seconds
        uint256 endDate;       // unix seconds
        bool active;
    }

    event LeaseCreated(uint256 indexed leaseId, address indexed landlord, address indexed tenant);
    event LeaseTerminated(uint256 indexed leaseId);

    uint256 public nextLeaseId = 1;
    mapping(uint256 => Lease) public leases;
    mapping(address => uint256[]) private _leaseIdsByLandlord;
    mapping(address => uint256[]) private _leaseIdsByTenant;

    modifier onlyLandlord(uint256 leaseId) {
        require(leases[leaseId].landlord == msg.sender, "Only landlord");
        _;
    }

    modifier onlyLandlordOrTenant(uint256 leaseId) {
        require(
            leases[leaseId].landlord == msg.sender || leases[leaseId].tenant == msg.sender,
            "Only landlord or tenant"
        );
        _;
    }

    function createLease(
        address tenant,
        string memory leaseCID,
        uint256 rentAmount,
        address token,
        uint256 periodSeconds,
        uint256 startDate,
        uint256 endDate
    ) external returns (uint256 leaseId) {
        require(tenant != address(0), "Invalid tenant");
        require(bytes(leaseCID).length > 0, "leaseCID required");
        require(rentAmount > 0, "rentAmount required");
        require(periodSeconds > 0, "period required");
        require(startDate < endDate, "start < end");

        leaseId = nextLeaseId++;
        leases[leaseId] = Lease({
            leaseId: leaseId,
            landlord: msg.sender,
            tenant: tenant,
            leaseCID: leaseCID,
            rentAmount: rentAmount,
            token: token,
            periodSeconds: periodSeconds,
            startDate: startDate,
            endDate: endDate,
            active: true
        });

        _leaseIdsByLandlord[msg.sender].push(leaseId);
        _leaseIdsByTenant[tenant].push(leaseId);

        emit LeaseCreated(leaseId, msg.sender, tenant);
    }

    function updateLease(
        uint256 leaseId,
        string memory newLeaseCID,
        uint256 newRentAmount,
        address newToken,
        uint256 newPeriodSeconds,
        uint256 newStartDate,
        uint256 newEndDate
    ) external onlyLandlord(leaseId) {
        Lease storage l = leases[leaseId];
        require(l.active, "inactive");
        if (bytes(newLeaseCID).length > 0) l.leaseCID = newLeaseCID;
        if (newRentAmount > 0) l.rentAmount = newRentAmount;
        l.token = newToken;
        if (newPeriodSeconds > 0) l.periodSeconds = newPeriodSeconds;
        if (newStartDate > 0) l.startDate = newStartDate;
        if (newEndDate > 0) l.endDate = newEndDate;
    }

    function terminateLease(uint256 leaseId) external onlyLandlordOrTenant(leaseId) {
        Lease storage l = leases[leaseId];
        require(l.active, "already inactive");
        l.active = false;
        emit LeaseTerminated(leaseId);
    }

    function getLease(uint256 leaseId) external view returns (Lease memory) {
        return leases[leaseId];
    }

    function getLeaseIdsByLandlord(address landlord) external view returns (uint256[] memory) {
        return _leaseIdsByLandlord[landlord];
    }

    function getLeaseIdsByTenant(address tenant) external view returns (uint256[] memory) {
        return _leaseIdsByTenant[tenant];
    }
}


