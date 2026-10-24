// Cuts a Mapbox Vector Tile down to the layers, features and properties a style uses. Keys and values are
// re-indexed for what remains; geometry is copied byte for byte, so shapes are exactly the source's.
import { PbfReader, PbfWriter } from "pbf";

/**
 * @typedef {{ keep?: (props: Record<string, unknown>, type: number) => boolean, props: string[] }} LayerRule
 * @param {Uint8Array} buf  An uncompressed tile.
 * @param {Record<string, LayerRule>} rules  Layers to keep; any other layer is dropped.
 * @returns {Uint8Array | null}  The cut tile, or null when nothing is left in it.
 */
export function cutTile(buf, rules) {
  const out = new PbfWriter();
  let layers = 0;
  new PbfReader(buf).readFields((tag, _, pbf) => {
    if (tag !== 3) return;
    const layer = readLayer(pbf);
    const rule = rules[layer.name];
    if (!rule) return;
    const cut = cutLayer(layer, rule);
    if (cut.features.length === 0) return;
    out.writeMessage(3, writeLayer, cut);
    layers++;
  }, null);
  return layers ? out.finish() : null;
}

function readLayer(pbf) {
  return pbf.readMessage((tag, l, p) => {
    if (tag === 15) l.version = p.readVarint();
    else if (tag === 1) l.name = p.readString();
    else if (tag === 2) l.features.push(p.readMessage(readFeature, { tags: [], type: 0, geometry: new Uint8Array(0) }));
    else if (tag === 3) l.keys.push(p.readString());
    else if (tag === 4) l.values.push(p.readMessage(readValue, [0, null]));
    else if (tag === 5) l.extent = p.readVarint();
  }, { version: 2, name: "", extent: 4096, keys: [], values: [], features: [] });
}

function readFeature(tag, f, p) {
  if (tag === 2) p.readPackedVarint(f.tags);
  else if (tag === 3) f.type = p.readVarint();
  else if (tag === 4) f.geometry = p.readBytes(); // packed command integers, kept as they are
  // tag 1 (id) is dropped: the style uses no feature state.
}

/** A value as [field number, value], so it is written back with the same protobuf type. */
function readValue(tag, v, p) {
  v[0] = tag;
  if (tag === 1) v[1] = p.readString();
  else if (tag === 2) v[1] = p.readFloat();
  else if (tag === 3) v[1] = p.readDouble();
  else if (tag === 4) v[1] = p.readVarint(true);
  else if (tag === 5) v[1] = p.readVarint();
  else if (tag === 6) v[1] = p.readSVarint();
  else if (tag === 7) v[1] = p.readBoolean();
}

function cutLayer(layer, rule) {
  const keys = [], values = [], keyIndex = new Map(), valueIndex = new Map(), features = [];
  for (const f of layer.features) {
    if (rule.keep) {
      const props = {};
      for (let i = 0; i < f.tags.length; i += 2) props[layer.keys[f.tags[i]]] = layer.values[f.tags[i + 1]][1];
      if (!rule.keep(props, f.type)) continue;
    }
    const tags = [];
    for (let i = 0; i < f.tags.length; i += 2) {
      const key = layer.keys[f.tags[i]];
      if (!rule.props.includes(key)) continue;
      const value = layer.values[f.tags[i + 1]];
      let k = keyIndex.get(key);
      if (k === undefined) keyIndex.set(key, (k = keys.push(key) - 1));
      const id = `${value[0]}:${value[1]}`;
      let v = valueIndex.get(id);
      if (v === undefined) valueIndex.set(id, (v = values.push(value) - 1));
      tags.push(k, v);
    }
    features.push({ type: f.type, tags, geometry: f.geometry });
  }
  return { version: layer.version, name: layer.name, extent: layer.extent, keys, values, features };
}

function writeLayer(l, pbf) {
  pbf.writeVarintField(15, l.version);
  pbf.writeStringField(1, l.name);
  for (const f of l.features) pbf.writeMessage(2, writeFeature, f);
  for (const k of l.keys) pbf.writeStringField(3, k);
  for (const v of l.values) pbf.writeMessage(4, writeValue, v);
  pbf.writeVarintField(5, l.extent);
}

function writeFeature(f, pbf) {
  if (f.tags.length) pbf.writePackedVarint(2, f.tags);
  pbf.writeVarintField(3, f.type);
  pbf.writeBytesField(4, f.geometry);
}

function writeValue([tag, value], pbf) {
  if (tag === 1) pbf.writeStringField(1, value);
  else if (tag === 2) pbf.writeFloatField(2, value);
  else if (tag === 3) pbf.writeDoubleField(3, value);
  else if (tag === 6) pbf.writeSVarintField(6, value);
  else if (tag === 7) pbf.writeBooleanField(7, value);
  else pbf.writeVarintField(tag, value); // 4 int64, 5 uint64
}
