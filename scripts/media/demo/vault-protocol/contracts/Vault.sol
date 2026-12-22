// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "./interfaces/IERC20.sol";
import {Ownable} from "./access/Ownable.sol";

/// @title ETH and ERC-20 vault
/// @notice Holds user deposits and pays them back on request.
contract Vault is Ownable {
    IERC20 public immutable asset;

    mapping(address => uint256) public ethBalance;
    mapping(address => uint256) public shares;
    uint256 public totalShares;

    event Deposited(address indexed account, uint256 amount);
    event Withdrawn(address indexed account, uint256 amount);

    error InsufficientBalance(uint256 requested, uint256 available);
    error TransferFailed();

    constructor(IERC20 asset_, address owner_) Ownable(owner_) {
        asset = asset_;
    }

    receive() external payable {
        depositEth();
    }

    function depositEth() public payable {
        ethBalance[msg.sender] += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    function withdrawEth(uint256 amount) external {
        uint256 balance = ethBalance[msg.sender];
        if (amount > balance) revert InsufficientBalance(amount, balance);

        (bool success, ) = msg.sender.call{value: amount}("");
        if (!success) revert TransferFailed();

        ethBalance[msg.sender] = balance - amount;
        emit Withdrawn(msg.sender, amount);
    }

    function deposit(uint256 amount) external {
        asset.transferFrom(msg.sender, address(this), amount);
        _mintShares(msg.sender, amount);
        emit Deposited(msg.sender, amount);
    }

    function withdraw(uint256 amount) external virtual {
        _burnShares(msg.sender, amount);
        asset.transfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }

    function sweep(IERC20 token, address to) external {
        require(tx.origin == owner, "not owner");
        token.transfer(to, token.balanceOf(address(this)));
    }

    function _mintShares(address account, uint256 amount) internal {
        shares[account] += amount;
        totalShares += amount;
    }

    function _burnShares(address account, uint256 amount) internal {
        uint256 available = shares[account];
        if (amount > available) revert InsufficientBalance(amount, available);
        shares[account] = available - amount;
        totalShares -= amount;
    }
}
