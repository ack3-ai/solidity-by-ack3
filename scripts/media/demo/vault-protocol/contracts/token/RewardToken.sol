// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "./ERC20.sol";
import {Ownable} from "../access/Ownable.sol";

/// @title Reward token minted by the staking vault
contract RewardToken is ERC20, Ownable {
    constructor(address minter) ERC20("Vault Reward", "vRWD") Ownable(minter) {}

    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}
