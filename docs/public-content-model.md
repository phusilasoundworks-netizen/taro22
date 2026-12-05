# TARO22 Public Content Model (Admin-ready foundation)

This document defines the content structure that public pages currently present. It is intentionally separate from account, room, customer, and reading data.

## Current public pages
- `/` — product landing page (existing `index.html`)
- `/about.html` — platform overview and operating principles
- `/services.html` — currently available features and feature limitations
- `/guide.html` — mother and customer instructions plus FAQs
- `/privacy.html` — privacy notice draft; legal review and official contact channel are still required
- `/terms.html` — terms draft; legal review and official contact channel are still required

## Future CMS entities
When the admin backend is built, use structured records rather than editing page HTML directly:

### site_settings
- `site_name`, `canonical_origin`, `logo_asset`
- `support_email`, `support_url`, `social_links`
- `default_meta_title`, `default_meta_description`

### public_pages
- `slug` (unique), `title`, `description`, `content_json`
- `status` (draft/published), `published_at`, `updated_at`
- `seo_title`, `seo_description`, `canonical_path`, `og_image`

### public_navigation
- `label`, `href`, `sort_order`, `is_visible`

### public_faqs
- `question`, `answer`, `sort_order`, `is_published`

### legal_documents
- `document_type` (privacy/terms), `version`, `content_json`
- `effective_at`, `published_at`, `status`

## Design rules for the future admin
1. Public pages should read published content only; drafts must never leak to public routes.
2. Keep public content separate from private user, customer, room, and tarot-reading records.
3. Preserve stable slugs and canonical URLs when editing content.
4. Record who changed content and when (audit log).
5. Validate and sanitize rich text before publishing.
6. Support draft preview, publish, unpublish, and revision history.
7. Keep privacy and terms versioned with an effective date and an explicit acceptance record if later required.
8. Do not store secrets, payment credentials, OTP values, or private account data in public content records.

## Current implementation
The public pages are static HTML templates with shared styles. This keeps the first release fast and crawlable. The content model above is the migration target for a future admin/CMS layer; it is not a live CMS yet.
