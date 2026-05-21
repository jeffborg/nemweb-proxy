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
