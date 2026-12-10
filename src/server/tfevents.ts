import fs from 'node:fs';

export interface TfScalarEvent {
  tag: string;
  step: number;
  wallTime: number;
  value: number;
}

/**
 * Pure TypeScript zero-dependency reader for TensorBoard `events.out.tfevents.*` files.
 * Decodes TFRecord framing and Protobuf wire format for both:
 *  - Classic PyTorch/tensorboardX Summary.Value.simple_value (field 2, float32)
 *  - TensorFlow 2.x Summary.Value.tensor (field 8, TensorProto float/double/int)
 */
export function parseTfEventsBuffer(buf: Buffer, maxRecords = 200_000): TfScalarEvent[] {
  const events: TfScalarEvent[] = [];
  let offset = 0;
  let records = 0;

  while (offset + 16 <= buf.length && records < maxRecords) {
    const lenLow = buf.readUInt32LE(offset);
    const lenHigh = buf.readUInt32LE(offset + 4);
    // Guard against corrupted or huge >64MB single scalar event frames
    if (lenHigh !== 0 || lenLow > 64 * 1024 * 1024) {
      break;
    }
    const dataStart = offset + 12;
    const dataEnd = dataStart + lenLow;
    if (dataEnd + 4 > buf.length) {
      break;
    }

    const eventSlice = buf.subarray(dataStart, dataEnd);
    decodeEventProto(eventSlice, events);

    offset = dataEnd + 4;
    records++;
  }

  return events;
}

export function parseTfEventsFile(filePath: string, maxBytes = 64 * 1024 * 1024): TfScalarEvent[] {
  const stat = fs.statSync(filePath);
  if (stat.size === 0) return [];
  if (stat.size <= maxBytes) {
    return parseTfEventsBuffer(fs.readFileSync(filePath));
  }
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(maxBytes);
    const bytesRead = fs.readSync(fd, buf, 0, maxBytes, 0);
    return parseTfEventsBuffer(buf.subarray(0, bytesRead));
  } finally {
    fs.closeSync(fd);
  }
}

function readVarint(buf: Buffer, pos: number): [bigint, number] | null {
  let result = 0n;
  let shift = 0n;
  let i = pos;
  while (i < buf.length && shift <= 63n) {
    const byte = buf[i++];
    result |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return [result, i];
    }
    shift += 7n;
  }
  return null;
}

function skipField(buf: Buffer, pos: number, wireType: number): number | null {
  switch (wireType) {
    case 0: {
      const v = readVarint(buf, pos);
      return v ? v[1] : null;
    }
    case 1:
      return pos + 8 <= buf.length ? pos + 8 : null;
    case 2: {
      const lenV = readVarint(buf, pos);
      if (!lenV) return null;
      const len = Number(lenV[0]);
      const end = lenV[1] + len;
      return end <= buf.length && len >= 0 ? end : null;
    }
    case 5:
      return pos + 4 <= buf.length ? pos + 4 : null;
    default:
      return null;
  }
}

function decodeEventProto(buf: Buffer, out: TfScalarEvent[]): void {
  let pos = 0;
  let wallTime = 0;
  let step = 0;
  const summaries: Buffer[] = [];

  while (pos < buf.length) {
    const tagVar = readVarint(buf, pos);
    if (!tagVar) break;
    const key = Number(tagVar[0]);
    pos = tagVar[1];
    const fieldNum = key >>> 3;
    const wireType = key & 0x07;

    if (fieldNum === 1 && wireType === 1 && pos + 8 <= buf.length) {
      wallTime = buf.readDoubleLE(pos);
      pos += 8;
    } else if (fieldNum === 2 && wireType === 0) {
      const stepVar = readVarint(buf, pos);
      if (!stepVar) break;
      step = Number(BigInt.asIntN(64, stepVar[0]));
      pos = stepVar[1];
    } else if (fieldNum === 5 && wireType === 2) {
      const lenVar = readVarint(buf, pos);
      if (!lenVar) break;
      const len = Number(lenVar[0]);
      const start = lenVar[1];
      if (start + len > buf.length) break;
      summaries.push(buf.subarray(start, start + len));
      pos = start + len;
    } else {
      const next = skipField(buf, pos, wireType);
      if (next === null) break;
      pos = next;
    }
  }

  for (const sumBuf of summaries) {
    decodeSummaryProto(sumBuf, step, wallTime, out);
  }
}

function decodeSummaryProto(buf: Buffer, step: number, wallTime: number, out: TfScalarEvent[]): void {
  let pos = 0;
  while (pos < buf.length) {
    const tagVar = readVarint(buf, pos);
    if (!tagVar) break;
    const key = Number(tagVar[0]);
    pos = tagVar[1];
    const fieldNum = key >>> 3;
    const wireType = key & 0x07;

    if (fieldNum === 1 && wireType === 2) {
      const lenVar = readVarint(buf, pos);
      if (!lenVar) break;
      const len = Number(lenVar[0]);
      const start = lenVar[1];
      if (start + len > buf.length) break;
      const val = decodeSummaryValueProto(buf.subarray(start, start + len));
      if (val) {
        out.push({
          tag: val.tag,
          step,
          wallTime,
          value: val.value,
        });
      }
      pos = start + len;
    } else {
      const next = skipField(buf, pos, wireType);
      if (next === null) break;
      pos = next;
    }
  }
}

function decodeSummaryValueProto(buf: Buffer): { tag: string; value: number } | null {
  let pos = 0;
  let tag: string | null = null;
  let nodeName: string | null = null;
  let scalarValue: number | undefined;

  while (pos < buf.length) {
    const tagVar = readVarint(buf, pos);
    if (!tagVar) break;
    const key = Number(tagVar[0]);
    pos = tagVar[1];
    const fieldNum = key >>> 3;
    const wireType = key & 0x07;

    if ((fieldNum === 1 || fieldNum === 7) && wireType === 2) {
      const lenVar = readVarint(buf, pos);
      if (!lenVar) break;
      const len = Number(lenVar[0]);
      const start = lenVar[1];
      if (start + len > buf.length) break;
      const str = buf.subarray(start, start + len).toString('utf8');
      if (fieldNum === 1) tag = str;
      else nodeName = str;
      pos = start + len;
    } else if (fieldNum === 2 && wireType === 5 && pos + 4 <= buf.length) {
      scalarValue = buf.readFloatLE(pos);
      pos += 4;
    } else if (fieldNum === 8 && wireType === 2) {
      const lenVar = readVarint(buf, pos);
      if (!lenVar) break;
      const len = Number(lenVar[0]);
      const start = lenVar[1];
      if (start + len > buf.length) break;
      const tensorVal = decodeTensorScalarProto(buf.subarray(start, start + len));
      if (tensorVal !== undefined) {
        scalarValue = tensorVal;
      }
      pos = start + len;
    } else {
      const next = skipField(buf, pos, wireType);
      if (next === null) break;
      pos = next;
    }
  }

  const finalTag = tag || nodeName;
  if (!finalTag || scalarValue === undefined) {
    return null;
  }
  return { tag: finalTag, value: scalarValue };
}

function decodeTensorScalarProto(buf: Buffer): number | undefined {
  let pos = 0;
  let dtype = 0;
  let tensorContent: Buffer | null = null;
  let directVal: number | undefined;

  while (pos < buf.length) {
    const tagVar = readVarint(buf, pos);
    if (!tagVar) break;
    const key = Number(tagVar[0]);
    pos = tagVar[1];
    const fieldNum = key >>> 3;
    const wireType = key & 0x07;

    if (fieldNum === 1 && wireType === 0) {
      const v = readVarint(buf, pos);
      if (!v) break;
      dtype = Number(v[0]);
      pos = v[1];
    } else if (fieldNum === 4 && wireType === 2) {
      const lenVar = readVarint(buf, pos);
      if (!lenVar) break;
      const len = Number(lenVar[0]);
      const start = lenVar[1];
      if (start + len > buf.length) break;
      tensorContent = buf.subarray(start, start + len);
      pos = start + len;
    } else if (fieldNum === 5) {
      // repeated float float_val
      if (wireType === 5 && pos + 4 <= buf.length) {
        directVal = buf.readFloatLE(pos);
        pos += 4;
      } else if (wireType === 2) {
        const lenVar = readVarint(buf, pos);
        if (!lenVar) break;
        const len = Number(lenVar[0]);
        const start = lenVar[1];
        if (len >= 4 && start + len <= buf.length) {
          directVal = buf.readFloatLE(start);
        }
        pos = start + len;
      } else {
        break;
      }
    } else if (fieldNum === 6) {
      // repeated double double_val
      if (wireType === 1 && pos + 8 <= buf.length) {
        directVal = buf.readDoubleLE(pos);
        pos += 8;
      } else if (wireType === 2) {
        const lenVar = readVarint(buf, pos);
        if (!lenVar) break;
        const len = Number(lenVar[0]);
        const start = lenVar[1];
        if (len >= 8 && start + len <= buf.length) {
          directVal = buf.readDoubleLE(start);
        }
        pos = start + len;
      } else {
        break;
      }
    } else if (fieldNum === 7 || fieldNum === 10) {
      // repeated int_val / int64_val
      if (wireType === 0) {
        const v = readVarint(buf, pos);
        if (!v) break;
        directVal = Number(BigInt.asIntN(64, v[0]));
        pos = v[1];
      } else {
        const next = skipField(buf, pos, wireType);
        if (next === null) break;
        pos = next;
      }
    } else {
      const next = skipField(buf, pos, wireType);
      if (next === null) break;
      pos = next;
    }
  }

  if (directVal !== undefined) return directVal;
  if (tensorContent) {
    // DT_FLOAT = 1, DT_DOUBLE = 2, DT_INT32 = 3, DT_INT64 = 9
    if (dtype === 1 && tensorContent.length >= 4) return tensorContent.readFloatLE(0);
    if (dtype === 2 && tensorContent.length >= 8) return tensorContent.readDoubleLE(0);
    if (dtype === 3 && tensorContent.length >= 4) return tensorContent.readInt32LE(0);
    if (dtype === 9 && tensorContent.length >= 8) return Number(tensorContent.readBigInt64LE(0));
  }
  return undefined;
}
