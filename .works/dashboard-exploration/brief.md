# Dashboard exploration

Implement all three groups from the dashboard review together. The API shape, insight inputs and controls change together, so ship them as a single versioned update. Keep the current visual design, Cloudflare Access, tracker and schema.

## Acceptance criteria

1. The Sites header stays aligned without placeholder text. Referrer names and channels include ya.ru, Grok, DeepSeek, daily.dev, Substack and Hashnode. Channel and website shares use the same base. Time comparisons require ten timed views per group. Mark partial coverage and mute empty page metrics.
2. Search the returned Pages rows when there are more than ten, sort numeric columns and toggle the previous series with rescaling. Show secondary metrics in chart tooltips, channel labels on websites and a refresh control with the data timestamp.
3. Show scroll notes with at least ten measured views, the leading page on peak buckets, and links to filter by channel or grouped referrer alongside a page. Add entry pages and a monthly all-time period without a comparison.
4. Keep filters isolated in cache keys. Preserve site-wide bounce semantics for matching visitors. Entry views include direct and external arrivals and exclude internal navigation. Likes lack source information, so omit them from these attribution views.
5. Exercise Workers tests, typechecking, a dry run, and a seeded local dashboard on desktop and phone in both themes. No production SQL or migrations.
