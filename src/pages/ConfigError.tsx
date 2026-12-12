import { Credit } from '../components/Layout';

/** Shown instead of the app when the deployment's Supabase settings can't work. */
export function ConfigErrorPage({ error }: { error: string }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className="card-surface w-full max-w-md p-5 sm:p-6" role="alert">
          <h1 className="font-display text-2xl font-bold tracking-tight">Setup problem</h1>
          <p className="mt-3 text-sm">{error}</p>
          <p className="mt-3 text-sm text-muted">
            Fix the GitHub Actions variable (Settings → Secrets and variables → Actions → Variables),
            then re-run the “Deploy to GitHub Pages” workflow. See docs/SUPABASE_SETUP.md, step 3.
          </p>
        </div>
      </div>
      <Credit />
    </div>
  );
}
