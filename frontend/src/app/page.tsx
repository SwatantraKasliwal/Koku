import App from '@/components/App';

// Read per request, not inlined at build: one image works with any client id.
export default function Page() {
  return <App googleClientId={process.env.GOOGLE_CLIENT_ID ?? ''} />;
}
