interface ImportMetaEnv {
  /** Cloudflare R2 URL of caltrain-corridor.pmtiles; empty means the committed dev fixture. */
  readonly PMTILES_URL?: string;
  readonly TRANSIT_511_API_KEY?: string;
}
