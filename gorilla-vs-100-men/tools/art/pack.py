"""Lists of numbers in a .glb file, the way src/world/pack.ts reads them."""
import json
import struct

import numpy as np

KINDS = {'float32': 'f32', 'uint16': 'u16', 'int16': 'i16', 'uint8': 'u8', 'int8': 'i8', 'uint32': 'u32'}


def pack(path, lists, notes=None):
    views, blobs, size = [], [], 0
    for name, data in lists.items():
        data = np.ascontiguousarray(data)
        raw = data.tobytes()
        views.append({'buffer': 0, 'byteOffset': size, 'byteLength': len(raw), 'name': f'{KINDS[data.dtype.name]}:{name}'})
        raw += b'\0' * (-len(raw) % 4)
        blobs.append(raw)
        size += len(raw)
    text = json.dumps({'asset': {'version': '2.0', 'generator': 'gorilla'}, 'buffers': [{'byteLength': size}], 'bufferViews': views, 'extras': notes}, separators=(',', ':'))
    text = text.encode('ascii')
    text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as file:
        file.write(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + size))
        file.write(struct.pack('<II', len(text), 0x4E4F534A) + text)
        file.write(struct.pack('<II', size, 0x004E4942) + b''.join(blobs))
    return 28 + len(text) + size
