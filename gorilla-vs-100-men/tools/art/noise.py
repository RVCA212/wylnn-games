"""Noise in space for points in numpy: soft value noise, and cells like those of old leather."""
import numpy as np


def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + iz.astype(np.int64) * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFF) / 0xFFFFFF


def value(points, size, seed=0):
    """From 0 to 1, with bumps about `size` wide."""
    p = np.asarray(points) / size
    cell = np.floor(p)
    f = p - cell
    f = f * f * f * (f * (f * 6 - 15) + 10)
    cell = cell.astype(np.int64)
    found = np.zeros(len(p))
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                found += w * _hash(cell[:, 0] + dx, cell[:, 1] + dy, cell[:, 2] + dz, seed)
    return found


def cloudy(points, size, octaves=4, seed=0):
    total, weight, found = 0.0, 1.0, np.zeros(len(points))
    for i in range(octaves):
        found += weight * value(points, size / 2 ** i, seed + i)
        total += weight
        weight *= 0.5
    return found / total


def cells(points, size, seed=0):
    """Distances to the nearest and the second nearest of many scattered places, in cells."""
    p = np.asarray(points) / size
    cell = np.floor(p).astype(np.int64)
    first, second = np.full(len(p), 9.0), np.full(len(p), 9.0)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = cell + np.array([dx, dy, dz])
                spot = c + np.stack([_hash(c[:, 0], c[:, 1], c[:, 2], seed + k) for k in range(3)], axis=1)
                d = np.linalg.norm(p - spot, axis=1)
                second = np.where(d < first, first, np.minimum(second, d))
                first = np.minimum(first, d)
    return first, second
