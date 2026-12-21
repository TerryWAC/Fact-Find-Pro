import { test, expect } from '@playwright/test'
import { isVercelDeploymentOrigin, resolveOutboundOrigin } from '../../src/lib/outbound-origin'

const PRODUCT = 'https://www.factfindpro.com'
const TEAM_ADDRESS = 'https://fact-find-pro-terry-blackburns-projects.vercel.app'
const production = { vercelEnv: 'production', productionOrigin: PRODUCT }

test('recognises Vercel deployment addresses and nothing else', () => {
  expect(isVercelDeploymentOrigin(TEAM_ADDRESS)).toBe(true)
  expect(isVercelDeploymentOrigin('https://fact-find-pro.vercel.app')).toBe(true)
  expect(isVercelDeploymentOrigin('https://fact-find-kd2pdpdhy-terry-blackburns-projects.vercel.app/')).toBe(true)
  expect(isVercelDeploymentOrigin('https://FACT-FIND-PRO.VERCEL.APP')).toBe(true)
  expect(isVercelDeploymentOrigin(PRODUCT)).toBe(false)
  expect(isVercelDeploymentOrigin('https://factfindpro.com')).toBe(false)
  expect(isVercelDeploymentOrigin('https://notvercel.app')).toBe(false)
  expect(isVercelDeploymentOrigin('https://vercel.app.example.com')).toBe(false)
  expect(isVercelDeploymentOrigin('not a url')).toBe(false)
})

test('a link sent from the team-only Vercel address carries the public product address', () => {
  expect(resolveOutboundOrigin(TEAM_ADDRESS, production)).toBe(PRODUCT)
  expect(resolveOutboundOrigin(`${TEAM_ADDRESS}/`, production)).toBe(PRODUCT)
  expect(resolveOutboundOrigin('https://fact-find-pro.vercel.app', production)).toBe(PRODUCT)
})

test('an attached custom domain is left as the admin used it', () => {
  expect(resolveOutboundOrigin(PRODUCT, production)).toBe(PRODUCT)
  expect(resolveOutboundOrigin('https://factfindpro.com/', production)).toBe('https://factfindpro.com')
})

test('a configured public address wins over the built-in one, unless it is a Vercel address too', () => {
  expect(
    resolveOutboundOrigin(TEAM_ADDRESS, { ...production, appUrl: 'https://app.example-adviser.co.uk/' }),
  ).toBe('https://app.example-adviser.co.uk')
  expect(
    resolveOutboundOrigin(TEAM_ADDRESS, { ...production, appUrl: 'https://fact-find-pro.vercel.app' }),
  ).toBe(PRODUCT)
  expect(resolveOutboundOrigin(TEAM_ADDRESS, { ...production, appUrl: '   ' })).toBe(PRODUCT)
  expect(resolveOutboundOrigin(TEAM_ADDRESS, { ...production, appUrl: 'not a url' })).toBe(PRODUCT)
})

test('an unusable request origin in production falls back to the product address', () => {
  expect(resolveOutboundOrigin('', production)).toBe(PRODUCT)
  expect(resolveOutboundOrigin('not a url', production)).toBe(PRODUCT)
})

test('previews and local runs keep pointing at themselves', () => {
  const previewAddress = 'https://fact-find-pro-git-some-branch-terry-blackburns-projects.vercel.app'
  expect(resolveOutboundOrigin(previewAddress, { vercelEnv: 'preview', productionOrigin: PRODUCT })).toBe(previewAddress)
  expect(resolveOutboundOrigin('http://localhost:3008/', { productionOrigin: PRODUCT })).toBe('http://localhost:3008')
})
