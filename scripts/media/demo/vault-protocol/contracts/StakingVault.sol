// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "./interfaces/IERC20.sol";
import {Vault} from "./Vault.sol";
import {RewardToken} from "./token/RewardToken.sol";

/// @title Vault that pays staking rewards
contract StakingVault is Vault {
    RewardToken public immutable rewardToken;
    uint256 public rewardRate = 1e16;

    mapping(address => uint256) public lastClaim;

    event RewardPaid(address indexed account, uint256 reward);

    constructor(IERC20 asset_, address owner_) Vault(asset_, owner_) {
        rewardToken = new RewardToken(address(this));
    }

    function setRewardRate(uint256 newRate) external onlyOwner {
        rewardRate = newRate;
    }

    function pendingReward(address account) public view returns (uint256) {
        uint256 elapsed = block.timestamp - lastClaim[account];
        return (shares[account] * rewardRate * elapsed) / 1e18;
    }

    function claim() public {
        uint256 reward = pendingReward(msg.sender);
        lastClaim[msg.sender] = block.timestamp;
        rewardToken.mint(msg.sender, reward);
        emit RewardPaid(msg.sender, reward);
    }

    function withdraw(uint256 amount) external override {
        claim();
        _burnShares(msg.sender, amount);
        asset.transfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }
}
