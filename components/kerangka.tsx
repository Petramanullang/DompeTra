import type { CSSProperties } from "react";
/* Kerangka meniru letak isi aslinya, supaya halaman tidak bergeser saat data tiba. */
const B = ({ l, t = "1em", g }: { l: string; t?: string; g?: CSSProperties }) => <span className="tulang" style={{ width: l, height: t, ...g }} />;
const Muat = ({ children }: { children: React.ReactNode }) => <div role="status" aria-label="Memuat"><div aria-hidden>{children}</div></div>;

export const KerangkaBaris = ({ n = 6, sub = true }: { n?: number; sub?: boolean }) => <div className="daftar">{Array.from({ length: n }, (_, i) => (
  <div className="satu" key={i}><span style={{ display: "grid", gap: ".45rem", flex: 1 }}><B l={`${[42, 30, 52, 36][i % 4]}%`} />{sub && <B l="24%" t=".75em" />}</span><B l="5.5rem" /></div>))}</div>;
const Kepala = ({ l = "11rem", tombol = true }) => <div className="kepala"><B l={l} t="2.1rem" />{tombol && <B l="10rem" t="2.75rem" g={{ borderRadius: 99 }} />}</div>;

export const KerangkaIsiRingkasan = () => <Muat>
  <div className="kini"><div style={{ display: "grid", gap: ".9rem", alignContent: "start" }}><B l="8rem" /><B l="min(17rem, 80%)" t="3rem" /><B l="100%" t="1.25rem" g={{ marginTop: ".6rem" }} /><B l="70%" /></div>
    <div style={{ display: "grid", gap: ".9rem", alignContent: "start" }}><B l="11rem" /><B l="100%" t="2.6rem" /><B l="100%" t="2.6rem" /><B l="60%" /></div></div>
  <div className="dua"><div className="tumpuk"><div className="panel"><B l="14rem" t="1.3rem" /><B l="100%" t="250px" g={{ marginTop: "1.5rem", borderRadius: 12 }} /></div><KerangkaBaris n={4} /></div>
    <div className="tumpuk"><div><B l="12rem" t="1.3rem" /><span className="tulang" style={{ width: 210, height: 210, borderRadius: "50%", margin: "1rem auto" }} /><KerangkaBaris n={4} sub={false} /></div></div></div></Muat>;
export const KerangkaRingkasan = () => <><Kepala l="16rem" /><KerangkaIsiRingkasan /></>;
export const KerangkaDaftarTransaksi = () => <Muat><div className="kiri-muat"><B l="15rem" /><KerangkaBaris n={8} /></div></Muat>;
export const KerangkaTransaksi = () => <><Kepala /><div className="induk"><div><div className="saring"><B l="100%" t="2.75rem" g={{ borderRadius: 99 }} /><div className="deret">{[1, 2, 3, 4].map((i) => <B key={i} l="8.5rem" t="2.5rem" g={{ borderRadius: 99, flex: "none" }} />)}</div></div><KerangkaDaftarTransaksi /></div>
  <div className="rinci" aria-hidden><B l="60%" t="1.3rem" /><B l="80%" t="2.4rem" g={{ marginTop: ".8rem" }} /></div></div></>;
export const KerangkaKategori = () => <Muat><Kepala l="17rem" /><div className="kolom"><div><B l="8rem" t="1.3rem" /><KerangkaBaris n={8} sub={false} /></div><div><B l="8rem" t="1.3rem" /><KerangkaBaris n={4} sub={false} /></div></div></Muat>;
export const KerangkaDompet = () => <Muat><Kepala l="8rem" /><B l="10rem" /><B l="min(18rem, 80%)" t="3rem" g={{ margin: ".6rem 0 1.6rem" }} /><div style={{ maxWidth: 760 }}><B l="100%" t="1.4rem" g={{ marginBottom: ".6rem" }} /><KerangkaBaris n={5} /></div></Muat>;
export const KerangkaUtang = () => <Muat><Kepala l="14rem" /><div className="kolom">{[1, 2].map((i) => <div key={i}><B l="9rem" /><B l="12rem" t="2.4rem" g={{ margin: ".5rem 0 1rem" }} /><KerangkaBaris n={3} /></div>)}</div></Muat>;
