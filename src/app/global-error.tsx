'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem', textAlign: 'center' }}>
        <h2>Something went wrong</h2>
        <p style={{ color: '#666', marginBottom: '1rem' }}>{error.message || 'An unexpected error occurred.'}</p>
        <button
          type="button"
          onClick={() => reset()}
          style={{
            padding: '0.5rem 1rem',
            cursor: 'pointer',
            backgroundColor: '#0ea5e9',
            color: 'white',
            border: 'none',
            borderRadius: '0.25rem',
          }}
        >
          Try again
        </button>
        <p style={{ marginTop: '1.5rem' }}>
          <a href="/" style={{ color: '#0ea5e9' }}>Go home</a>
        </p>
      </body>
    </html>
  );
}
