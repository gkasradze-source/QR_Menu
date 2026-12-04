import { describe, expect, it } from 'vitest';
import { googleLimits, monthKey, placeQuery, shapePlace, writeReviewUrl } from '../../src/lib/places';
import { parseFeatures } from '../../src/lib/features';
import { parseHome } from '../../src/lib/home';

describe('Google place answer', () => {
  const g = {
    rating: 4.24, userRatingCount: 80, googleMapsUri: 'https://maps.google.com/?cid=1',
    reviews: [
      { rating: 5, text: { text: 'Great', languageCode: 'en' }, originalText: { text: 'Супер', languageCode: 'ru' }, relativePublishTimeDescription: '2 months ago',
        authorAttribution: { displayName: 'Nino', uri: 'https://www.google.com/maps/contrib/1', photoUri: 'https://lh3.googleusercontent.com/a' }, googleMapsUri: 'https://www.google.com/maps/reviews/x' },
      { rating: 3, text: { text: '<img src=x onerror=alert(1)>', languageCode: 'en' }, originalText: { languageCode: 'en' }, authorAttribution: { displayName: 'Bob', uri: 'javascript:alert(1)', photoUri: 'http://x' } },
      { rating: 4, authorAttribution: {} },
    ],
  };
  it('keeps rating, count, link and up to 5 reviews as Google sent them', () => {
    const p = shapePlace(g);
    expect(p.r).toBe(4.2);
    expect(p.n).toBe(80);
    expect(p.reviews).toHaveLength(2);
    expect(p.reviews[0]).toMatchObject({ a: 'Nino', s: 5, t: 'Great', w: '2 months ago', tr: 1 });
    // text stays text (the page sets textContent); links must be https
    expect(p.reviews[1]).toMatchObject({ a: 'Bob', au: '', ap: '', t: '<img src=x onerror=alert(1)>' });
    expect(p.reviews[1]!.tr).toBeUndefined();
  });
  it('survives an empty or odd answer', () => {
    expect(shapePlace(null)).toEqual({ r: null, n: 0, url: '', reviews: [] });
    expect(shapePlace({ rating: 9, reviews: 'x' })).toEqual({ r: null, n: 0, url: '', reviews: [] });
  });
});

describe('finding the place', () => {
  it('reads a place ID, a Google Maps link or plain words', () => {
    expect(placeQuery('ChIJN1t_tDeuEmsRUsoyG83frY4')).toEqual({ placeId: 'ChIJN1t_tDeuEmsRUsoyG83frY4' });
    expect(placeQuery('https://www.google.com/maps/place/Erdinger+Batumi/@41.65,41.63,17z/data=x')).toEqual({ text: 'Erdinger Batumi' });
    expect(placeQuery('https://www.google.com/maps/search/?api=1&query=Erdinger&query_place_id=ChIJN1t_tDeuEmsRUsoyG83frY4')).toEqual({ placeId: 'ChIJN1t_tDeuEmsRUsoyG83frY4' });
    expect(placeQuery('https://maps.app.goo.gl/AbC123')).toEqual({ url: 'https://maps.app.goo.gl/AbC123' });
    expect(placeQuery('Erdinger, Batumi')).toEqual({ text: 'Erdinger, Batumi' });
    expect(placeQuery('  ')).toEqual({});
  });
  it('links happy guests to the place\'s own "write a review" page', () => {
    expect(writeReviewUrl('ChIJN1t_tDeuEmsRUsoyG83frY4')).toBe('https://search.google.com/local/writereview?placeid=ChIJN1t_tDeuEmsRUsoyG83frY4');
  });
  it('counts calls per month in Georgia time', () => {
    expect(monthKey(new Date('2026-12-31T21:00:00Z'))).toBe('2027-01');
    expect(monthKey(new Date('2026-12-31T19:00:00Z'))).toBe('2026-12');
  });
});

describe('settings', () => {
  it('Google reviews are off; a bad place ID is dropped', () => {
    expect(parseFeatures('{"gplace":{"on":true,"placeId":"bad id!","cap":5}}').gplace).toEqual({ on: true, placeId: '', query: '' });
  });
  it('monthly Google limits are set for the whole platform: 500 per restaurant, 1,000 in all', () => {
    expect(googleLimits({})).toEqual({ venue: 500, total: 1000 });
    expect(googleLimits({ GOOGLE_VENUE_MONTHLY: '200', GOOGLE_TOTAL_MONTHLY: '5000' })).toEqual({ venue: 200, total: 5000 });
    expect(googleLimits({ GOOGLE_VENUE_MONTHLY: 'x', GOOGLE_TOTAL_MONTHLY: '-1' })).toEqual({ venue: 500, total: 1000 });
  });
  it('dish lists stay a full list unless the owner picks round photos', () => {
    expect(parseHome('{}').layout).toBe('list');
    expect(parseHome('{"layout":"rounds","watermark":true}')).toMatchObject({ layout: 'rounds', watermark: true });
    expect(parseHome('{"layout":"zigzag"}').layout).toBe('list');
  });
});
