# Bluetuskr

## Local development

Create a `.env.local` file in the project root with the Supabase project URL and publishable key:

```env
VITE_SUPABASE_URL=https://aclbpwkmpwtdnkcpmvmm.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-project-publishable-key
```

Get the publishable key from the Supabase project API settings. Restart the Vite dev server after changing environment variables, then run `npm run dev`.
