// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Simple m-of-n MultiSig Wallet
contract MultiSigWallet {
    event Deposit(address indexed sender, uint256 amount);
    event SubmitTransaction(uint indexed txId, address indexed to, uint256 value, bytes data);
    event ConfirmTransaction(address indexed owner, uint indexed txId);
    event RevokeConfirmation(address indexed owner, uint indexed txId);
    event ExecuteTransaction(uint indexed txId, bool success, bytes returnData);
    event OwnerAdded(address indexed owner);
    event RequirementChanged(uint indexed newRequired);

    address[] public owners;
    mapping(address => bool) public isOwner;
    uint256 public numConfirmationsRequired;

    struct Transaction {
        address to;
        uint256 value;
        bytes data;
        bool executed;
        uint256 numConfirmations;
    }

    Transaction[] public transactions;
    mapping(uint => mapping(address => bool)) public confirmations;

    modifier onlyOwner() { require(isOwner[msg.sender], "not owner"); _; }
    modifier txExists(uint _txId) { require(_txId < transactions.length, "tx does not exist"); _; }
    modifier notExecuted(uint _txId) { require(!transactions[_txId].executed, "tx executed"); _; }
    modifier notConfirmed(uint _txId) { require(!confirmations[_txId][msg.sender], "already confirmed"); _; }
    /// Only the wallet itself (via a tx to address(this)) can call
    modifier onlySelf() { require(msg.sender == address(this), "only wallet"); _; }

    constructor(address[] memory _owners, uint256 _numConfirmationsRequired) {
        require(_owners.length > 0, "owners required");
        require(
            _numConfirmationsRequired > 0 && _numConfirmationsRequired <= _owners.length,
            "invalid required"
        );
        for (uint i = 0; i < _owners.length; i++) {
            address owner = _owners[i];
            require(owner != address(0), "invalid owner");
            require(!isOwner[owner], "owner not unique");
            isOwner[owner] = true;
            owners.push(owner);
        }
        numConfirmationsRequired = _numConfirmationsRequired;
    }

    // receive ETH
    receive() external payable {
        emit Deposit(msg.sender, msg.value);
    }

    // --- submit / confirm / revoke / execute ---

    function submitTransaction(address _to, uint256 _value, bytes calldata _data)
        external
        onlyOwner
        returns (uint txId)
    {
        txId = transactions.length;
        transactions.push(Transaction({
            to: _to,
            value: _value,
            data: _data,
            executed: false,
            numConfirmations: 0
        }));
        emit SubmitTransaction(txId, _to, _value, _data);
    }

    function confirmTransaction(uint _txId)
        external
        onlyOwner
        txExists(_txId)
        notExecuted(_txId)
        notConfirmed(_txId)
    {
        confirmations[_txId][msg.sender] = true;
        transactions[_txId].numConfirmations += 1;
        emit ConfirmTransaction(msg.sender, _txId);
    }

    function revokeConfirmation(uint _txId)
        external
        onlyOwner
        txExists(_txId)
        notExecuted(_txId)
    {
        require(confirmations[_txId][msg.sender], "not confirmed");
        confirmations[_txId][msg.sender] = false;
        transactions[_txId].numConfirmations -= 1;
        emit RevokeConfirmation(msg.sender, _txId);
    }

    function executeTransaction(uint _txId)
        external
        onlyOwner
        txExists(_txId)
        notExecuted(_txId)
    {
        Transaction storage txn = transactions[_txId];
        require(txn.numConfirmations >= numConfirmationsRequired, "insufficient confirmations");
        txn.executed = true;

        (bool ok, bytes memory ret) = txn.to.call{value: txn.value}(txn.data);
        emit ExecuteTransaction(_txId, ok, ret);
        require(ok, "tx failed");
    }

    // --- admin changes via onlySelf (governed by multisig) ---

    function addOwner(address _owner) external onlySelf {
        require(_owner != address(0), "invalid owner");
        require(!isOwner[_owner], "already owner");
        isOwner[_owner] = true;
        owners.push(_owner);
        emit OwnerAdded(_owner);
        require(numConfirmationsRequired <= owners.length, "fix requirement");
    }

    function changeRequirement(uint _required) external onlySelf {
        require(_required > 0 && _required <= owners.length, "bad requirement");
        numConfirmationsRequired = _required;
        emit RequirementChanged(_required);
    }

    // --- getters ---

    function getOwners() external view returns (address[] memory) { return owners; }
    function getTransactionCount() external view returns (uint) { return transactions.length; }

    function getTransaction(uint _txId) external view returns (
        address to, uint value, bytes memory data, bool executed, uint numConf
    ) {
        Transaction storage t = transactions[_txId];
        return (t.to, t.value, t.data, t.executed, t.numConfirmations);
    }

    function isConfirmedBy(uint _txId, address _owner) external view returns (bool) {
        return confirmations[_txId][_owner];
    }
}
