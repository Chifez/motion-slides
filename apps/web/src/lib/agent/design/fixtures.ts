import type { DesignDirectionId } from './directions'

/** A fixed, explicitly illustrative corpus for structural tests and rendered review. */
export function designFixture(direction: DesignDirectionId) {
  return {
    documentTitle: 'A more thoughtful product',
    brief: { audience: 'Product and engineering teams', purpose: 'Explain a proposed direction', tone: 'Clear and confident', direction, rationale: 'Evaluation fixture for this visual direction.', assumptions: [] },
    slides: [
      { id: 'opening', layout: 'hero', title: 'Make room for better ideas', kicker: 'A product perspective', subtitle: 'Less friction. More time for the work that matters.' },
      { id: 'chapter', layout: 'section', title: 'Start with the people', kicker: '01 / Understand', subtitle: 'Build from the needs we can observe.' },
      { id: 'principle', layout: 'statement', title: 'Clarity is a product feature', subtitle: 'Every decision should help someone take their next step.' },
      { id: 'perspectives', layout: 'split', title: 'Connect ambition to execution', items: [
        { heading: 'The promise', body: 'Help teams communicate an idea clearly and move forward together.' },
        { heading: 'The practice', body: 'Keep the content editable, the evidence visible, and the next action specific.' },
      ] },
      { id: 'pillars', layout: 'bento', title: 'Three principles guide the work', items: [
        { heading: 'Purpose before decoration', body: 'Choose one idea per slide and give it enough space to be understood.' },
        { heading: 'Keep the evidence', body: 'Show the source behind the claim.' },
        { heading: 'Design for change', body: 'Leave every element editable.' },
      ] },
      { id: 'steps', layout: 'roadmap', title: 'A deliberate path to delivery', items: [
        { heading: 'Discover', body: 'Understand the audience and the decision.' },
        { heading: 'Compose', body: 'Build a narrative with a coherent visual direction.' },
        { heading: 'Review', body: 'Check the content and the rendered result.' },
      ] },
      { id: 'evidence', layout: 'metric', title: 'Make the evidence visible', items: [{ value: '42%', heading: 'Illustrative result', body: 'A demonstration value for layout review, not a measured product outcome.' }], source: 'Source: synthetic evaluation fixture; illustrative data only.' },
      { id: 'architecture', layout: 'architecture', title: 'Keep the request path explicit', nodes: [
        { id: 'client', shapeType: 'client', label: 'Client', layer: 'Experience' },
        { id: 'api', shapeType: 'server', label: 'API', layer: 'Services' },
        { id: 'store', shapeType: 'database', label: 'Storage', layer: 'Services' },
      ], edges: [{ from: 'client', to: 'api', label: 'Request' }, { from: 'api', to: 'store', label: 'Read' }], sections: [{ layer: 'Experience', label: 'Experience' }, { layer: 'Services', label: 'Services' }] },
      { id: 'chart', layout: 'chart', title: 'Compare the same measure', charts: [{ id: 'illustrative-chart', title: 'Illustrative completion time', unit: 'min', chartType: 'bar', data: [{ label: 'Before', value: 12 }, { label: 'After', value: 8 }] }], source: 'Source: synthetic evaluation fixture; illustrative data only.' },
      { id: 'comparison', layout: 'table', title: 'Make the trade-offs readable', tables: [{ id: 'options', title: 'Approaches', columns: [{ id: 'option', header: 'Option' }, { id: 'benefit', header: 'Benefit' }], rows: [{ id: 'a', cells: ['Template', 'Consistency'] }, { id: 'b', cells: ['Composition', 'Flexibility'] }] }] },
      { id: 'implementation', layout: 'code', title: 'Keep the implementation editable', codeBlocks: [{ id: 'example-code', title: 'example.ts', language: 'typescript', value: 'const brief = await understand(request)\nconst deck = compose(brief)\nawait review(deck)', highlightLines: [2] }] },
      { id: 'next', layout: 'closing', title: 'Choose the next useful step', subtitle: 'Agree on the brief, build a small example, and review it together.' },
      { id: 'matrix', layout: 'quadrant-2x2', title: 'Map the available choices', axes: { xLow: 'Less effort', xHigh: 'More effort', yLow: 'Lower impact', yHigh: 'Higher impact' }, items: [
        { heading: 'Quick wins', body: 'Useful changes with a small footprint.' }, { heading: 'Strategic bets', body: 'Longer work with durable value.' },
        { heading: 'Keep simple', body: 'Make incremental improvements.' }, { heading: 'Reconsider', body: 'Test the assumption before committing.' },
      ] },
      { id: 'funnel', layout: 'funnel', title: 'Follow the path to action', items: [
        { heading: 'Discover', value: '100', body: 'Illustrative visitors' }, { heading: 'Explore', value: '64', body: 'Illustrative visitors' }, { heading: 'Act', value: '23', body: 'Illustrative visitors' },
      ], source: 'Source: synthetic evaluation fixture; illustrative data only.' },
      { id: 'timeline', layout: 'timeline', title: 'Move in deliberate stages', items: [
        { heading: 'Research', value: 'Q1', body: 'Observe needs.' }, { heading: 'Prototype', value: 'Q2', body: 'Test options.' }, { heading: 'Launch', value: 'Q3', body: 'Ship and learn.' },
      ] },
      { id: 'pricing', layout: 'pricing-tiers', title: 'Choose a path that fits', items: [
        { heading: 'Starter', value: '$0', body: 'One project\nBasic export\nCommunity help' },
        { heading: 'Team', value: '$20', body: 'Shared projects\nMore exports\nTeam support', featured: true },
        { heading: 'Enterprise', value: 'Custom', body: 'Private space\nAdmin controls\nDedicated help' },
      ], source: 'Source: synthetic evaluation fixture; illustrative pricing only.' },
      { id: 'quotation', layout: 'quote-portrait', title: '“Give every idea enough room to breathe.”', source: 'Synthetic evaluation fixture', subtitle: 'Illustrative quotation for layout review.' },
      { id: 'scoreboard', layout: 'multi-metric', title: 'Read the signals together', items: [
        { heading: 'Completion', value: '82%', body: 'Illustrative only' }, { heading: 'Speed', value: '3.2×', body: 'Illustrative only' }, { heading: 'Satisfaction', value: '91%', body: 'Illustrative only' },
      ], source: 'Source: synthetic evaluation fixture; illustrative data only.' },
      { id: 'photography', layout: 'full-bleed-image', title: 'A new point of view', subtitle: 'Make the next chapter visible.', image: { src: `/images/library/${direction}-arches.webp`, alt: 'Architectural arch illustration', attribution: 'MotionSlides editorial library' } },
      { id: 'gallery', layout: 'image-gallery', title: 'See the possibilities side by side', images: [
        { src: `/images/library/${direction}-orbit.webp`, alt: 'Geometric orbit illustration', caption: 'First view' },
        { src: `/images/library/${direction}-contours.webp`, alt: 'Topographic contour illustration', caption: 'Second view' },
      ] },
    ],
    transitions: 'fade',
  }
}
