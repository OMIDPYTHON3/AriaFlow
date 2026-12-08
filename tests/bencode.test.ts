import { describe, expect, it } from 'vitest'
import { parseBencode, parseTorrent, type BencodeValue } from '../src/lib/bencode'

function encode(value: unknown): Uint8Array {
  if (typeof value === 'number') return new TextEncoder().encode(`i${value}e`)
  if (typeof value === 'string') {
    const bytes = new TextEncoder().encode(value)
    return new Uint8Array([...new TextEncoder().encode(`${bytes.length}:`), ...bytes])
  }
  if (value instanceof Uint8Array) {
    return new Uint8Array([...new TextEncoder().encode(`${value.length}:`), ...value])
  }
  if (Array.isArray(value)) {
    return new Uint8Array([
      ...new TextEncoder().encode('l'),
      ...value.flatMap((item) => [...encode(item)]),
      ...new TextEncoder().encode('e'),
    ])
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b),
    )
    return new Uint8Array([
      ...new TextEncoder().encode('d'),
      ...entries.flatMap(([key, item]) => [...encode(key), ...encode(item)]),
      ...new TextEncoder().encode('e'),
    ])
  }
  throw new Error('unsupported')
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

describe('bencode', () => {
  it('parses primitives, lists, and dictionaries', () => {
    const value = parseBencode(new TextEncoder().encode('d4:listl3:onei42eee')) as {
      list: [Uint8Array, number]
    }
    expect(new TextDecoder().decode(value.list[0])).toBe('one')
    expect(value.list[1]).toBe(42)
  })

  it('rejects malformed data', () => {
    expect(() => parseBencode(new TextEncoder().encode('d3:key'))).toThrow()
    expect(() => parseBencode(new TextEncoder().encode('i12'))).toThrow()
  })

  it('extracts a single-file torrent', () => {
    const bytes = encode({
      announce: 'http://tracker.example/announce',
      info: {
        name: 'single.bin',
        length: 1234,
        'piece length': 16384,
        pieces: new Uint8Array(20),
      },
    })
    const parsed = parseTorrent(toArrayBuffer(bytes))
    expect(parsed.name).toBe('single.bin')
    expect(parsed.totalLength).toBe(1234)
    expect(parsed.isMultiFile).toBe(false)
    expect(parsed.files).toEqual([{ index: 1, path: 'single.bin', length: 1234 }])
  })

  it('extracts a multi-file torrent with aria2 file indices', () => {
    const bytes = encode({
      info: {
        name: 'album',
        'piece length': 32768,
        pieces: new Uint8Array(40),
        files: [
          { length: 10, path: ['one.txt'] },
          { length: 20, path: ['nested', 'two.bin'] },
        ],
      },
    })
    const parsed = parseTorrent(toArrayBuffer(bytes))
    expect(parsed.isMultiFile).toBe(true)
    expect(parsed.totalLength).toBe(30)
    expect(parsed.files).toEqual([
      { index: 1, path: 'album/one.txt', length: 10 },
      { index: 2, path: 'album/nested/two.bin', length: 20 },
    ])
  })

  it('rejects a file without an info dictionary', () => {
    const bytes = encode({ announce: 'http://tracker.example' })
    expect(() => parseTorrent(toArrayBuffer(bytes))).toThrow(/info dictionary/i)
  })

  it('exposes a typed bencode value', () => {
    const value: BencodeValue = parseBencode(new TextEncoder().encode('i7e'))
    expect(value).toBe(7)
  })
})
