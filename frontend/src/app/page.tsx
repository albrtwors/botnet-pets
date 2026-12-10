import { AppShell } from "@/components/AppShell";
import { Providers } from "@/providers/Providers";

export default function HomePage() {
  return (
    <Providers>
      <AppShell />
    </Providers>
  );
}
