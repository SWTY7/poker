/** Per-information-set state the sampled-CFR walk keeps. */
export interface MccfrNode {
  actions: string[]
  regretSum: number[]
  strategySum: number[]
}

/**
 * The two update rules of sampled CFR, made swappable. Hooks mutate the node
 * in place and must not draw from the RNG (the draw order is part of the
 * contract). `iteration` is 1-based. The `strategy` argument is a copy, so a
 * rule may scribble on it without disturbing sampling.
 *
 * Note: `MccfrOptions.plus` is ignored when a `variant` is given; the rule
 * owns its own regret flooring.
 */
export interface UpdateRule {
  /**
   * Own-pass regret update. `actionValues[i]` is the sampled value of action i,
   * `value` the strategy-weighted value, `strategy` the current regret-matched
   * strategy at this node.
   */
  applyRegret(
    node: MccfrNode,
    actionValues: number[],
    value: number,
    iteration: number,
    strategy: number[],
  ): void
  /** Opponent-pass average-strategy accumulation. */
  accumulateAverage(node: MccfrNode, strategy: number[], iteration: number): void
  /** Optional hook after both seats have been walked (e.g. discounting). */
  afterIteration?(nodes: Map<string, MccfrNode>, iteration: number): void
  /**
   * Optional hook once, right after the last iteration and before the average
   * strategy is read. Lets a lazy rule flush any pending per-node work.
   */
  finish?(nodes: Map<string, MccfrNode>, iterations: number): void
}
