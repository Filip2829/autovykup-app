import test from "node:test";
import assert from "node:assert/strict";
import { auctionNoticeFromReport, auctionNoticeKey, reconcileAuctionNotices, markAuctionNoticesRead } from "./auctionNotices.js";

const report = (changes = {}) => auctionNoticeFromReport({
  listing_id: "AA12345", title: "Renault Zoe", verified_on: "2026-12-25",
  pdf_name: "AUTO1_AA12345_20261225_v1.pdf", total_cost_czk: "240000.00",
  ...changes,
});

test("first load shows existing reports as unread without a duplicate toast", () => {
  const first = reconcileAuctionNotices([report()]);
  assert.deepEqual(first.received, []);
  assert.equal(first.state.auctionKnown.length, 1);
  assert.deepEqual(first.state.auctionRead, []);
});

test("after an empty initial load the first saved report is new", () => {
  const empty = reconcileAuctionNotices([]);
  const entry = report();
  const next = reconcileAuctionNotices([entry], empty.state);
  assert.deepEqual(next.received, [entry]);
  assert.deepEqual(next.state.auctionRead, []);
  const read = markAuctionNoticesRead(next.state, [entry]);
  const unchanged = reconcileAuctionNotices([entry], read);
  assert.deepEqual(unchanged.received, []);
  assert.deepEqual(unchanged.state.auctionRead, [auctionNoticeKey(entry)]);
});

test("separate same-day PDF revision or material cost update is unread once", () => {
  const first = report();
  const state = markAuctionNoticesRead(reconcileAuctionNotices([first]).state, [first]);
  const revised = report({ pdf_name: "AUTO1_AA12345_20261225_v2.pdf" });
  const result = reconcileAuctionNotices([revised], state);
  assert.deepEqual(result.received, [revised]);
  assert.deepEqual(result.state.auctionRead, []);
  const price = report({ total_cost_czk: 245000 });
  assert.notEqual(auctionNoticeKey(first), auctionNoticeKey(price));
});

test("decision updates and equivalent numeric values do not create an alert", () => {
  const a = report({ decision: "undecided" });
  const b = report({ decision: "suitable", total_cost_czk: 240000 });
  assert.equal(auctionNoticeKey(a), auctionNoticeKey(b));
});

test("removed reports are pruned and read state is separate per user", () => {
  const entry = report();
  const a = markAuctionNoticesRead(reconcileAuctionNotices([entry]).state, [entry]);
  const b = reconcileAuctionNotices([entry]).state;
  assert.equal(a.auctionRead.length, 1);
  assert.deepEqual(b.auctionRead, []);
  const cleared = reconcileAuctionNotices([], a).state;
  assert.deepEqual(cleared.auctionKnown, []);
  assert.deepEqual(cleared.auctionRead, []);
  assert.deepEqual(reconcileAuctionNotices([entry], cleared).received, [entry]);
});

test("marking auction reports read does not alter existing valuation state", () => {
  const entry = report();
  const previous = { known: ["manager:123"], read: ["customer:321"], ...reconcileAuctionNotices([entry]).state };
  const result = markAuctionNoticesRead(previous, [entry]);
  assert.deepEqual(result.known, previous.known);
  assert.deepEqual(result.read, previous.read);
  assert.equal(result.auctionRead.length, 1);
});
