import { useRef } from 'react'
import { X } from 'lucide-react'
import { useLockedDialog } from '../hooks'
import type { WalletChoice } from '../store'

const WALLETS: { name: WalletChoice; hint: string }[] = [
  { name: 'Phantom', hint: 'Browser extension' },
  { name: 'Solflare', hint: 'Browser extension' },
]

interface Props {
  open: boolean
  onClose: () => void
  onChoose: (name: WalletChoice) => void
}

export function WalletDialog({ open, onClose, onChoose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useLockedDialog(open, ref)

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="wallet-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <form method="dialog" onSubmit={(e) => e.preventDefault()}>
        <div className="dialog-head">
          <h2 id="wallet-title">Connect wallet</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <p className="muted">Choose the extension in this browser. Inside the wallet, set the network to Devnet.</p>
        <div className="wallet-choices">
          {WALLETS.map((item) => (
            <button key={item.name} type="button" className="btn wallet-choice" onClick={() => onChoose(item.name)}>
              <span>{item.name}</span>
              <span className="muted">{item.hint}</span>
            </button>
          ))}
        </div>
      </form>
    </dialog>
  )
}
