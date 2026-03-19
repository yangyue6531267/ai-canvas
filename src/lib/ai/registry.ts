import type { ProviderAdapter, ProviderConfig } from './types';
import { OpenAIChatAdapter } from './adapters/openai-chat';
import { OpenAIImagesAdapter } from './adapters/openai-images';
import { CustomEndpointAdapter } from './adapters/custom-endpoint';

const chatAdapter = new OpenAIChatAdapter();
const imagesAdapter = new OpenAIImagesAdapter();
const customAdapter = new CustomEndpointAdapter();

export function getAdapter(config: ProviderConfig): ProviderAdapter {
  switch (config.apiMode) {
    case 'images':
      return imagesAdapter;
    case 'custom':
      return customAdapter;
    case 'chat':
    default:
      return chatAdapter;
  }
}
