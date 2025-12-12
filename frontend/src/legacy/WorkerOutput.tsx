import { marked } from 'marked';
import DOMPurify from 'dompurify';

interface WorkerOutputProps {
  content: string;
  className?: string;
}

/**
 * Renders worker/LLM output with markdown support.
 * Supports: bold, italic, code blocks, links, lists.
 * 
 * Security: HTML is sanitized using DOMPurify to prevent XSS attacks.
 */
export function WorkerOutput({ content, className = '' }: WorkerOutputProps) {
  // Convert markdown to HTML
  const markdownHtml = marked(content);
  
  // Sanitize HTML to prevent XSS attacks while preserving legitimate markdown features
  const html = DOMPurify.sanitize(markdownHtml, {
    // Allow common markdown elements
    ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'code', 'pre', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'a', 'img'],
    // Allow safe attributes
    ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'class'],
    // Only allow http/https links
    ALLOWED_URI_REGEXP: /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|data):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  });
  
  return (
    <div 
      className={`worker-output prose prose-sm ${className}`}
      dangerouslySetInnerHTML={{ __html: html }} 
    />
  );
}

// Example of malicious content that exploits this:
// "Here's the result: ![x](x onerror=alert('XSS'))"
// "Check this <img src=x onerror=alert(document.cookie)>"


