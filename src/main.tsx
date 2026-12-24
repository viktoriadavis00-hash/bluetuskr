import { createRoot } from "react-dom/client";
import "./index.css";

const root = createRoot(document.getElementById("root")!);
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
  root.render(
    <main className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
      <section className="max-w-xl space-y-4 rounded-lg border bg-card p-6 shadow-sm">
        <h1 className="text-xl font-semibold">Local preview needs Supabase configuration</h1>
        <p className="text-sm text-muted-foreground">
          Add these variables to <code>.env.local</code>, then restart the dev server:
        </p>
        <pre className="overflow-x-auto rounded bg-muted p-4 text-sm">
          VITE_SUPABASE_URL=https://aclbpwkmpwtdnkcpmvmm.supabase.co
          {"\n"}VITE_SUPABASE_PUBLISHABLE_KEY=your-project-publishable-key
        </pre>
      </section>
    </main>
  );
} else {
  void Promise.all([import("./i18n"), import("./App.tsx")])
    .then(([, { default: App }]) => root.render(<App />))
    .catch(error => {
      console.error("Unable to start the application:", error);
      root.render(
        <main className="flex min-h-screen items-center justify-center bg-background p-6 text-center text-foreground">
          <p role="alert">The application failed to start. Check the browser console and dev server output for details.</p>
        </main>
      );
    });
}
