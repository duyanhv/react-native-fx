internal enum FxShaderCatalog {
  internal static let curatedShaderIds: Set<String> = [
    "fractal-clouds", "ink-smoke", "liquid-chrome", "loop", "dots",
    "aurora", "noise-field", "plasma", "caustics", "edge-glow",
  ]

  internal static func contains(_ shaderId: String) -> Bool {
    return curatedShaderIds.contains(shaderId)
  }
}
