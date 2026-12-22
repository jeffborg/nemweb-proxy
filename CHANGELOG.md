# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Added
- Cloudflare Worker for streaming NEMWeb data
- Path-based API: `/Reports/CURRENT/<FolderName>`, `/latest`, `/filename.zip`
- HTML directory listing parser
- Zip file streaming via `ReadableStream`
- ETag and `If-Modified-Since` conditional caching
- CORS support on all endpoints
- Integration tests against live nemweb.com.au
- `?limit=` and `?match=` filters on folder listings
- `/live` serves the current dispatch summary from AEMO's dashboard API
- Edge and browser caching: long-lived for immutable zips, 15s for listings

### Fixed
- `/latest` now sends the `ETag` and `Last-Modified` its conditional requests rely on
- Response headers such as `ETag` and `X-File-Name` are readable cross-origin
