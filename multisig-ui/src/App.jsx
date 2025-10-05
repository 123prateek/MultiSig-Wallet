import { useEffect, useState } from "react";
import { ethers } from "ethers";

const MULTISIG_ABI = [
  "function submitTransaction(address to,uint256 value,bytes data) external returns (uint)",
  "function confirmTransaction(uint txId) external",
  "function revokeConfirmation(uint txId) external",
  "function executeTransaction(uint txId) external",
  "function getTransactionCount() external view returns (uint)",
  "function getTransaction(uint txId) external view returns (address to,uint value,bytes data,bool executed,uint numConf)",
  "function numConfirmationsRequired() external view returns (uint)",
  "function getOwners() external view returns (address[])",
  "function isConfirmedBy(uint txId,address owner) external view returns (bool)",
];

const FACTORY_ABI = [
  "event WalletCreated(address indexed wallet,address[] owners,uint256 required)",
  "function create(address[] owners,uint256 required) external returns (address)",
];

export default function App() {
  const [provider, setProvider] = useState(null);
  const [signer, setSigner] = useState(null);
  const [account, setAccount] = useState("");
  const [factory, setFactory] = useState(null);

  const [ownersText, setOwnersText] = useState("");
  const [required, setRequired] = useState(2);
  const [newWallet, setNewWallet] = useState("");

  const [walletAddr, setWalletAddr] = useState("");
  const [wallet, setWallet] = useState(null);

  const [to, setTo] = useState("");
  const [valueEth, setValueEth] = useState("0.01");
  const [dataHex, setDataHex] = useState("0x");
  const [txCount, setTxCount] = useState(0);
  const [txId, setTxId] = useState(0);
  const [txInfo, setTxInfo] = useState(null);

  const factoryAddress = import.meta.env.VITE_FACTORY_ADDRESS;

  async function connect() {
    if (!window.ethereum) return alert("Install MetaMask");
    const prov = new ethers.BrowserProvider(window.ethereum);
    await prov.send("eth_requestAccounts", []);
    const s = await prov.getSigner();
    setProvider(prov);
    setSigner(s);
    setAccount(await s.getAddress());
  }

  useEffect(() => {
    if (!signer || !factoryAddress) return;
    setFactory(new ethers.Contract(factoryAddress, FACTORY_ABI, signer));
  }, [signer, factoryAddress]);

  function attachWallet() {
    if (!ethers.isAddress(walletAddr)) return alert("Bad wallet address");
    setWallet(new ethers.Contract(walletAddr, MULTISIG_ABI, signer));
  }

  async function createWallet() {
    if (!factory) return alert("Factory not ready");
    const owners = ownersText.split(",").map(s => s.trim()).filter(Boolean);
    if (owners.length === 0) return alert("Add at least one owner");
    if (required < 1 || required > owners.length) return alert("Bad required value");

    const tx = await factory.create(owners, required);
    const rc = await tx.wait();
    const evt = rc.logs
      .map(l => { try { return factory.interface.parseLog(l); } catch { return null; } })
      .find(x => x && x.name === "WalletCreated");
    const addr = evt?.args?.wallet;
    if (addr) {
      setNewWallet(addr);
      setWalletAddr(addr);
      setWallet(new ethers.Contract(addr, MULTISIG_ABI, signer));
      alert(`New wallet: ${addr}`);
    } else {
      alert("Creation succeeded; check console for logs.");
      console.log(rc);
    }
  }

  async function submitTx() {
    if (!wallet) return alert("Attach a wallet first");
    const value = ethers.parseEther(valueEth || "0");
    const tx = await wallet.submitTransaction(to, value, dataHex);
    await tx.wait();
    const count = await wallet.getTransactionCount();
    setTxCount(Number(count));
    alert(`Submitted txId ${Number(count) - 1}`);
  }

  async function refreshTx() {
    if (!wallet) return;
    const cnt = await wallet.getTransactionCount();
    setTxCount(Number(cnt));
    if (txId < Number(cnt)) {
      const t = await wallet.getTransaction(txId);
      setTxInfo({
        to: t[0],
        valueEth: ethers.formatEther(t[1]),
        data: t[2],
        executed: t[3],
        confirmations: Number(t[4]),
      });
    } else {
      setTxInfo(null);
    }
  }

  async function confirm() { await (await wallet.confirmTransaction(txId)).wait(); await refreshTx(); }
  async function revoke()   { await (await wallet.revokeConfirmation(txId)).wait(); await refreshTx(); }
  async function execute()  { await (await wallet.executeTransaction(txId)).wait(); await refreshTx(); }

  return (
    <div style={{ maxWidth: 900, margin: "2rem auto", fontFamily: "system-ui, sans-serif" }}>
      <h2>Multisig Wallet (m-of-n)</h2>
      <button onClick={connect}>
        {account ? `Connected: ${account.slice(0,6)}...` : "Connect MetaMask"}
      </button>

      <hr/>
      <h3>Create a new multisig (via Factory)</h3>
      <p>Owners (comma-separated addresses):</p>
      <textarea value={ownersText} onChange={e => setOwnersText(e.target.value)} rows={3} style={{width: "100%"}} />
      <p>Required confirmations (m):</p>
      <input value={required} onChange={e=>setRequired(Number(e.target.value))} type="number" min="1" />
      <br/><br/>
      <button onClick={createWallet} disabled={!factory}>Create Wallet</button>
      {newWallet && <p>✅ Created: <code>{newWallet}</code></p>}

      <hr/>
      <h3>Attach to an existing multisig</h3>
      <input style={{width: "100%"}} placeholder="0xWalletAddress" value={walletAddr} onChange={e=>setWalletAddr(e.target.value)} />
      <br/><br/>
      <button onClick={attachWallet} disabled={!signer}>Attach</button>

      <hr/>
      <h3>Submit a transaction</h3>
      <input style={{width:"100%"}} placeholder="To (0x...)" value={to} onChange={e=>setTo(e.target.value)} />
      <input style={{width:"100%"}} placeholder="Value in ETH" value={valueEth} onChange={e=>setValueEth(e.target.value)} />
      <input style={{width:"100%"}} placeholder="Data hex (0x...)" value={dataHex} onChange={e=>setDataHex(e.target.value)} />
      <br/><br/>
      <button onClick={submitTx} disabled={!wallet}>Submit</button>

      <hr/>
      <h3>Confirm / Execute</h3>
      <p>Total tx count: {txCount}</p>
      <input type="number" value={txId} onChange={e=>setTxId(Number(e.target.value))} />
      <button onClick={refreshTx} disabled={!wallet}>Refresh</button>
      {txInfo && (
        <div style={{border:"1px solid #ccc", borderRadius:8, padding:12, marginTop:12}}>
          <div><b>to:</b> {txInfo.to}</div>
          <div><b>value:</b> {txInfo.valueEth} ETH</div>
          <div><b>executed:</b> {String(txInfo.executed)}</div>
          <div><b>confirmations:</b> {txInfo.confirmations}</div>
        </div>
      )}
      <div style={{marginTop:12}}>
        <button onClick={confirm} disabled={!wallet}>Confirm</button>{" "}
        <button onClick={revoke} disabled={!wallet}>Revoke</button>{" "}
        <button onClick={execute} disabled={!wallet}>Execute</button>
      </div>
    </div>
  );
}
