import { PublicPassportScreen } from "@/components/place/PassportScreen";
import { PublicProviders } from "./PublicProviders";

// S12 публичный: /p/[token] (routes.publicPassport) — вне (app): без сайдбара, свои провайдеры API и тостов.
export default async function PublicPassportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <PublicProviders>
      <PublicPassportScreen token={decodeURIComponent(token)} />
    </PublicProviders>
  );
}
