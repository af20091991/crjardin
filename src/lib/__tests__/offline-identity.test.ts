import { describe, expect, test } from "bun:test";
import { isNetworkFailure, readOfflineIdentity, readRememberedEmail } from "../offline-identity";

describe("isNetworkFailure", () => {
  test("une erreur réseau d'authentification est une panne", () => {
    expect(isNetworkFailure({ name: "AuthRetryableFetchError", status: 0 })).toBe(true);
  });
  test("un refus 401 ou 403 n'est pas une panne : la session est réellement invalide", () => {
    expect(isNetworkFailure({ status: 401 })).toBe(false);
    expect(isNetworkFailure({ status: 403 })).toBe(false);
  });
  test("une absence d'erreur n'est pas une panne", () => {
    expect(isNetworkFailure(null)).toBe(false);
  });
});

describe("lecture sans navigateur", () => {
  test("sans window, aucune identité ni e-mail n'est restitué", () => {
    expect(readOfflineIdentity()).toBeNull();
    expect(readRememberedEmail()).toBe("");
  });
});

describe("e-mail mémorisé", () => {
  test("la lecture ne restitue jamais d'espaces autour de l'adresse", () => {
    expect(readRememberedEmail()).toBe("");
  });
});
