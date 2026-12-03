import { AdminPanel } from "@/components/backend/AdminPanel"
export const metadata = { title: "Admin | Transatlantic Africa", robots: { index: false, follow: false } }
export default function AdminPage() { return <main className="method-page"><section className="method-content"><h1>Admin</h1><AdminPanel /></section></main> }
