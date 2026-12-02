import { describe, expect, it } from "bun:test";
import {
  computeGeoScore,
  computeGlobalScore,
  computeSeoScore,
  isOwnDomain,
  OWN_SITE_LEVERS,
} from "@/lib/site-web-scoring";
import type { CompetitorDetails } from "@/lib/site-web-competitor-types";

const base = {
  performance_score: 100,
  accessibility_score: 100,
  ssl_ok: true,
  response_time_ms: 100,
};

const perfect = {
  version: 1,
  pagespeed: null,
  page: {
    title: "Jardin méditerranéen à Montpellier : création et entretien",
    meta_description: "x".repeat(140),
    h1_count: 1,
    canonical: null,
    json_ld_types: ["ProfessionalService", "FAQPage", "Service", "Organization", "Person"],
    word_count: 1300,
    internal_links: 60,
    images_total: 4,
    images_without_alt: 0,
  },
  http: { final_url: "https://x.fr", hsts: true, server: null, html_size_kb: 50 },
  files: { robots_txt: true, sitemap_url: "https://x.fr/sitemap.xml", sitemap_urls: 20 },
  content: { posts_total: 10, last_post_date: null, posts_last_90_days: 3 },
} as unknown as CompetitorDetails;

describe("computeSeoScore", () => {
  it("donne 100 à un site parfait", () => {
    const r = computeSeoScore({ ...base, details: perfect });
    expect(r.total).toBe(100);
    expect(r.coverage).toBe(100);
  });

  it("exclut les critères non mesurés sans pénaliser le total", () => {
    const r = computeSeoScore({ ...base, performance_score: null, details: null });
    const perf = r.criteria.find((c) => c.key === "performance");
    expect(perf?.points).toBeNull();
    expect(r.total).not.toBeNull();
    expect(r.coverage).toBeLessThan(100);
  });

  it("applique les seuils de contenu", () => {
    const short = { ...perfect, page: { ...perfect.page, word_count: 650 } } as CompetitorDetails;
    const c = computeSeoScore({ ...base, details: short }).criteria.find(
      (x) => x.key === "content",
    );
    expect(c?.points).toBe(5);
  });

  it("pénalise un temps de réponse lent", () => {
    const c = computeSeoScore({ ...base, response_time_ms: 6122, details: perfect }).criteria.find(
      (x) => x.key === "response",
    );
    expect(c?.points).toBe(0);
  });
});

describe("computeGeoScore", () => {
  it("valorise FAQPage et données locales", () => {
    const r = computeGeoScore({ ...base, details: perfect });
    const faq = r.criteria.find((c) => c.key === "faq");
    expect(faq?.points).toBe(10);
    expect(r.total).not.toBeNull();
  });

  it("marque les robots IA comme non mesurés", () => {
    const r = computeGeoScore({ ...base, details: perfect });
    expect(r.criteria.find((c) => c.key === "ai_crawlers")?.points).toBeNull();
  });

  it("un site sans données structurées obtient 0 sur le schéma local", () => {
    const bare = {
      ...perfect,
      page: { ...perfect.page, json_ld_types: ["WebSite"] },
    } as CompetitorDetails;
    const c = computeGeoScore({ ...base, details: bare }).criteria.find(
      (x) => x.key === "local_schema",
    );
    expect(c?.points).toBe(0);
  });
});

describe("OWN_SITE_LEVERS", () => {
  it("contient des axes avec identifiants uniques", () => {
    const ids = OWN_SITE_LEVERS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(OWN_SITE_LEVERS.length).toBeGreaterThan(0);
  });
});

describe("computeGlobalScore", () => {
  it("moyenne SEO et GEO", () => {
    const seo = computeSeoScore({ ...base, details: perfect });
    const geo = computeGeoScore({ ...base, details: perfect });
    const g = computeGlobalScore(seo, geo);
    expect(g.total).toBe(Math.round(((seo.total ?? 0) + (geo.total ?? 0)) / 2));
  });

  it("reste null si un score est indisponible", () => {
    const seo = computeSeoScore({ ...base, details: null });
    const geo = computeGeoScore({ ...base, details: null });
    expect(computeGlobalScore(seo, geo).total).toBeNull();
  });

  it("reconnaît le domaine de De la graine au jardin", () => {
    expect(isOwnDomain("https://www.delagraineaujardin.com/")).toBe(true);
    expect(isOwnDomain("vert-parc.com")).toBe(false);
  });
});
