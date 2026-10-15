import Link from "next/link";

export const metadata = { title: "Not allowed · School Performance Hub" };

export default function ForbiddenPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 px-4 py-10">
      <h1 className="text-xl font-semibold">403: Not allowed</h1>
      <p className="text-sm">Your role in this school doesn’t give you access to that page.</p>
      <Link href="/" className="text-sm underline underline-offset-4">
        Go to your home page
      </Link>
    </main>
  );
}
