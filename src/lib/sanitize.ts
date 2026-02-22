/**
 * Sanitize HTML before using with dangerouslySetInnerHTML to reduce XSS risk.
 * Use for content from Firestore or user input (about, help, missions, etc.).
 *
 * This implementation strips script tags and event handler attributes.
 * For stronger sanitization, install isomorphic-dompurify and use sanitizeWithDOMPurify.
 */
export function sanitizeHtml(html: string): string {
  if (typeof html !== 'string') return '';
  let out = html
    // Remove script tags and content
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    // Remove style tags and content (can contain expression() etc.)
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    // Remove event handler attributes (onclick, onerror, etc.)
    .replace(/\s+on\w+\s*=\s*["'][^"']*["']/gi, '')
    .replace(/\s+on\w+\s*=\s*[^\s>]+/gi, '')
    // Remove javascript: in href
    .replace(/\bhref\s*=\s*["']?\s*javascript:/gi, 'href="#"');
  return out;
}
