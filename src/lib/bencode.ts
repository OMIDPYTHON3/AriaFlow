export type BencodeValue = number | Uint8Array | BencodeValue[] | { [key: string]: BencodeValue }

const textDecoder = new TextDecoder()

function decodeText(value: Uint8Array): string {
  return textDecoder.decode(value)
}

class BencodeParser {
  private index = 0
  private readonly bytes: Uint8Array

  constructor(bytes: Uint8Array) {
    this.bytes = bytes
  }

  parse(): BencodeValue {
    const value = this.parseValue()
    if (this.index !== this.bytes.length) throw new Error('Unexpected trailing bencode data')
    return value
  }

  private parseValue(): BencodeValue {
    const byte = this.bytes[this.index]
    if (byte === undefined) throw new Error('Unexpected end of bencode data')
    if (byte === 0x69) return this.parseInteger()
    if (byte === 0x6c) return this.parseList()
    if (byte === 0x64) return this.parseDictionary()
    if (byte >= 0x30 && byte <= 0x39) return this.parseBytes()
    throw new Error(`Invalid bencode token at byte ${this.index}`)
  }

  private parseInteger(): number {
    this.index += 1
    const end = this.bytes.indexOf(0x65, this.index)
    if (end === -1) throw new Error('Unterminated bencode integer')
    const raw = decodeText(this.bytes.subarray(this.index, end))
    this.index = end + 1
    const value = Number(raw)
    if (!Number.isSafeInteger(value)) throw new Error('Invalid bencode integer')
    return value
  }

  private parseBytes(): Uint8Array {
    const colon = this.bytes.indexOf(0x3a, this.index)
    if (colon === -1) throw new Error('Invalid bencode string')
    const rawLength = decodeText(this.bytes.subarray(this.index, colon))
    const length = Number(rawLength)
    if (!Number.isSafeInteger(length) || length < 0) throw new Error('Invalid bencode length')
    const start = colon + 1
    const end = start + length
    if (end > this.bytes.length) throw new Error('Bencode string extends past end of data')
    this.index = end
    return this.bytes.subarray(start, end)
  }

  private parseList(): BencodeValue[] {
    this.index += 1
    const list: BencodeValue[] = []
    while (this.bytes[this.index] !== 0x65) {
      if (this.index >= this.bytes.length) throw new Error('Unterminated bencode list')
      list.push(this.parseValue())
    }
    this.index += 1
    return list
  }

  private parseDictionary(): { [key: string]: BencodeValue } {
    this.index += 1
    const dictionary: { [key: string]: BencodeValue } = {}
    while (this.bytes[this.index] !== 0x65) {
      if (this.index >= this.bytes.length) throw new Error('Unterminated bencode dictionary')
      const key = decodeText(this.parseBytes())
      dictionary[key] = this.parseValue()
    }
    this.index += 1
    return dictionary
  }
}

export function parseBencode(bytes: Uint8Array): BencodeValue {
  return new BencodeParser(bytes).parse()
}

export interface TorrentFileEntry {
  index: number
  path: string
  length: number
}

export interface ParsedTorrent {
  name: string
  totalLength: number
  files: TorrentFileEntry[]
  isMultiFile: boolean
}

function asDictionary(value: BencodeValue | undefined): { [key: string]: BencodeValue } | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Uint8Array)
    ? value
    : undefined
}

function asText(value: BencodeValue | undefined): string {
  return value instanceof Uint8Array ? decodeText(value) : ''
}

function asNumber(value: BencodeValue | undefined): number {
  return typeof value === 'number' ? value : 0
}

export function parseTorrent(buffer: ArrayBuffer): ParsedTorrent {
  const root = asDictionary(parseBencode(new Uint8Array(buffer)))
  const info = asDictionary(root?.info)
  if (!info) throw new Error('This file is not a valid .torrent (missing info dictionary)')

  const name = asText(info.name)
  const rawFiles = Array.isArray(info.files) ? info.files : []
  if (rawFiles.length > 0) {
    const files = rawFiles.map((entry, fileIndex) => {
      const file = asDictionary(entry)
      const pathParts = Array.isArray(file?.path) ? file.path.map((part) => asText(part)) : []
      return {
        index: fileIndex + 1,
        path: [name, ...pathParts].filter(Boolean).join('/'),
        length: asNumber(file?.length),
      }
    })
    return {
      name: name || 'Torrent',
      totalLength: files.reduce((sum, file) => sum + file.length, 0),
      files,
      isMultiFile: true,
    }
  }

  const length = asNumber(info.length)
  return {
    name: name || 'Torrent',
    totalLength: length,
    files: [{ index: 1, path: name || 'Torrent', length }],
    isMultiFile: false,
  }
}
