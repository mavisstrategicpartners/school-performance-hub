// Auth screens: one narrow centred column, built for a phone first.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-10">
      <p className="text-center text-sm font-medium tracking-wide text-muted-foreground">
        School Performance Hub
      </p>
      {children}
    </main>
  );
}
