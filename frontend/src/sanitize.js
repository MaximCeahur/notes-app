import DOMPurify from 'dompurify';
export function sanitizeContent(content) {
  return DOMPurify.sanitize(content, {
    ALLOWED_TAGS: ['b', 'i'],
    ALLOWED_ATTR: [],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
}
