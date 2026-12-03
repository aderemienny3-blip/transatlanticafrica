import { PageShell } from "@/components/backend/PageShell"
import { AuthForm } from "@/components/video/AuthForm"
export const metadata = { title: "Account | Transatlantic Africa" }
export default function AccountPage() {
  return <PageShell kicker="ACCOUNT" title={<>Join the<br /><em>conversation.</em></>} lead="An account lets you like, comment, subscribe and save playlists. Artists use the same account to manage their channel."><AuthForm next="/watch" /></PageShell>
}
