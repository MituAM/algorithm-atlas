import { describe, expect, it } from 'vitest';
import { RoadClass } from '../src/data/roadModel.ts';
import { direction, lanesPerDirection, parseMaxspeed, roadClass, speedKmh } from './osmTags.ts';

describe('OSM tag rules', () => {
  it('maps highway values to road classes, links included', () => {
    expect(roadClass({ highway: 'primary_link' })).toBe(RoadClass.Primary);
    expect(roadClass({ highway: 'residential' })).toBe(RoadClass.Residential);
    expect(roadClass({ highway: 'footway' })).toBeNull();
  });

  it('reads oneway tags and the implied oneways', () => {
    expect(direction({ oneway: 'yes' })).toBe('forward');
    expect(direction({ oneway: '-1' })).toBe('backward');
    expect(direction({ junction: 'roundabout' })).toBe('forward');
    expect(direction({ junction: 'roundabout', oneway: 'no' })).toBe('both');
    expect(direction({ highway: 'motorway' })).toBe('forward');
    expect(direction({ highway: 'primary' })).toBe('both');
    expect(direction({ oneway: 'reversible' })).toBeNull();
  });

  it('parses maxspeed values', () => {
    expect(parseMaxspeed('50')).toBe(50);
    expect(parseMaxspeed('30 mph')).toBe(48);
    expect(parseMaxspeed('RO:urban')).toBe(50);
    expect(parseMaxspeed('50;30')).toBe(50);
    expect(parseMaxspeed('signals')).toBeNull();
    expect(parseMaxspeed('0')).toBeNull();
    expect(parseMaxspeed(undefined)).toBeNull();
  });

  it('falls back to the class default speed', () => {
    expect(speedKmh({ maxspeed: 'none' }, RoadClass.Residential)).toBe(30);
    expect(speedKmh({ maxspeed: '70' }, RoadClass.Residential)).toBe(70);
  });

  it('splits a two-way lane count between directions', () => {
    expect(lanesPerDirection({ lanes: '4' }, 'both', RoadClass.Primary)).toEqual({
      forward: 2,
      backward: 2,
    });
    expect(lanesPerDirection({ lanes: '1' }, 'both', RoadClass.Residential)).toEqual({
      forward: 1,
      backward: 1,
    });
    expect(
      lanesPerDirection({ lanes: '3', 'lanes:forward': '2' }, 'both', RoadClass.Primary),
    ).toEqual({ forward: 2, backward: 1 });
  });

  it('gives a oneway all of its lanes in one direction', () => {
    expect(lanesPerDirection({ lanes: '3' }, 'forward', RoadClass.Primary)).toEqual({
      forward: 3,
      backward: 0,
    });
    expect(lanesPerDirection({}, 'backward', RoadClass.Secondary)).toEqual({
      forward: 0,
      backward: 1,
    });
  });
});
