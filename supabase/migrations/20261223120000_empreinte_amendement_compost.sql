-- Amendement / terreau : proxy compost issu de déchets de jardin (BEIS UK, Greenhouse gas reporting 2026).
-- 112,11 kgCO2e/tonne soit 0,11211 kgCO2e/kg (cradle-to-gate, transport inclus).
-- Proxy : source étrangère, à confirmer. Idempotent : ne modifie que la ligne encore sans valeur.
UPDATE public.pilot_carbon_factors
SET value = 0.11211,
    source = 'PROXY — BEIS (UK), Greenhouse gas reporting: conversion factors 2026, compost issu de déchets de jardin (112,11 kgCO2e/t, cradle-to-gate). Proxy hors Base Carbone, à confirmer.',
    millesime = '2026',
    status = 'valide'
WHERE code = 'materiau_amendement' AND value IS NULL;
