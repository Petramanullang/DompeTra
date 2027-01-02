export interface Dompet { id: number; name: string; opening_balance: number; aliases: string[]; sort: number; archived: boolean; balance: number; balance_set_at: string | null; interest: AturanBunga | null }
/** Persen per tahun. highRate berlaku untuk saldo mulai highFrom. */
export interface AturanBunga { rate: number; highRate?: number | null; highFrom?: number | null; from: string }
export interface Kategori { id: number; name: string; kind: "expense" | "income"; keywords: string[]; monthly_limit: number | null; sort: number }
export interface ItemStruk { name: string; qty: number; lineTotal: number; ownTotal?: number }
export interface RincianStruk {
  total: number; discount: number; tax: number; service: number; other: number;
  /** Total cetak dikurangi hasil hitung ulang. Nol berarti cocok. */
  selisih: number;
  /** false bila struk tidak memuat rincian item sehingga tidak bisa dicocokkan. */
  bisaDicek: boolean;
}
export type Arah = "they_owe" | "i_owe";
export interface Bagian { person: string; amount: number }
export interface Draf {
  kind: "expense" | "income" | "transfer" | "debt" | "debt_payment" | "batch" | "balance";
  amount: number;
  date: string;
  accountId: number | null;
  toAccountId?: number | null;
  categoryId?: number | null;
  merchant?: string | null;
  note?: string | null;
  source: "text" | "photo";
  person?: string;
  direction?: Arah;
  dueOn?: string | null;
  items?: ItemStruk[];
  receipt?: RincianStruk;
  splits?: Bagian[];
  fileId?: string;
  fileUniqueId?: string;
  peringatan?: string[];
  /** Terjadi pada hari saldo diatur, tetapi sebelum saldo itu diambil. */
  beforeBalance?: boolean;
  rows?: BarisRiwayat[];
  balances?: { accountId: number | null; amount: number; label: string }[];
}
export interface BarisRiwayat {
  name: string; date: string; kind: "expense" | "income" | "transfer"; amount: number;
  accountId: number; toAccountId?: number | null; categoryId: number | null; beforeBalance?: boolean;
  /** Alasan baris tidak ikut disimpan. */
  skip?: "ganda" | "asal" | "dipilih" | null;
  isiSaldo?: boolean;
}
export interface Transaksi {
  id: number; kind: "expense" | "income" | "transfer"; amount: number; occurred_on: string;
  category_id: number | null; account_id: number; to_account_id: number | null;
  merchant: string | null; note: string | null; source: string; receipt: RincianStruk | null; file_id: string | null; before_balance: boolean; created_at: string;
}
export interface Utang {
  id: number; person: string; direction: Arah; amount: number; paid: number; remaining: number;
  occurred_on: string; due_on: string | null; note: string | null; account_id: number | null;
}
