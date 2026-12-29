<script lang="ts">
  import type { PageProps } from "./$types";

  let { data }: PageProps = $props();

  const changes = (uncommitted: boolean | null) => (uncommitted === null ? "unknown" : uncommitted ? "yes" : "no");
</script>

<h1>SitePing on SvelteKit, customized</h1>

<p>
  The button in the bottom-right corner is the SitePing widget. Click it, draw a rectangle around anything on this
  page, write a comment and send it: the feedback goes to <code>/api/siteping</code> and comes back as a pin.
</p>

<section data-feedback-anchor="pricing">
  <h2>Pricing</h2>
  <p>Starter — 9 € / month. Pro — 29 € / month. Something to point at.</p>
</section>

<section data-feedback-anchor="version">
  <h2>Running version</h2>
  <dl>
    <dt>Version</dt>
    <dd>{data.build.version ?? "unknown"}</dd>
    <dt>Commit</dt>
    <dd><code>{data.build.commit ?? "unknown"}</code></dd>
    <dt>Date</dt>
    <dd>{data.build.date ?? "unknown"}</dd>
    <dt>Uncommitted changes</dt>
    <dd>{changes(data.build.uncommittedChanges)}</dd>
    <dt>Runs as</dt>
    <dd>{data.build.runs}</dd>
  </dl>
</section>

<style>
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 0.25rem 1rem;
  }
  dt {
    color: #6b7280;
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
</style>
