/**
 * Data lama (sesi login / akun admin di Supabase atau localStorage) masih bisa
 * berisi nama "Animeplay". Fungsi ini mengganti tampilannya jadi "Animekita"
 * tanpa mengubah data tersimpan, email, atau key penyimpanan.
 */
export function rebrand(text?: string | null): string {
  if (!text) return text ?? "";
  return text
    .replace(/ANIMEPLAY/g, "ANIMEKITA")
    .replace(/Animeplay/g, "Animekita")
    .replace(/animeplay/g, "animekita");
}
