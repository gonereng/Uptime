const n = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

export const limits = {
  monitorsPerOrg: n("MAX_MONITORS_PER_ORG", n("MAX_MONITORS_PER_USER", 50)),
  statusPagesPerOrg: n("MAX_STATUS_PAGES_PER_ORG", 20),
  membersPerOrg: n("MAX_MEMBERS_PER_ORG", 3),
  orgsPerUser: n("MAX_ORGS_PER_USER", 5),
  channelsPerOrg: n("MAX_CHANNELS_PER_ORG", 50),
  subscribersPerPage: n("MAX_SUBSCRIBERS_PER_PAGE", 1000),
  minIntervalSec: n("MIN_INTERVAL_SEC", 60),
};
