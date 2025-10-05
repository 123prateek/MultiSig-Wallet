// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./MultiSigWallet.sol";

contract MultiSigFactory {
    event WalletCreated(address indexed wallet, address[] owners, uint256 required);

    function create(address[] calldata owners, uint256 required) external returns (address wallet) {
        wallet = address(new MultiSigWallet(owners, required));
        emit WalletCreated(wallet, owners, required);
    }
}
