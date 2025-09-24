# llm_manager.py
import yaml
from pathlib import Path

# Provider SDKs
from openai import OpenAI
import ollama
from together import Together
from google import genai
import requests
import json


class LLMManager:
    def __init__(self, config_path="llm_config.yaml"):
        self.config = yaml.safe_load(Path(config_path).read_text())
        self.default_temp = self.config["defaults"].get("temperature", 0.6)
        self.default_max_tokens = self.config["defaults"].get("max_tokens", 512)
        self.default_model = self.config["defaults"].get("model")

        # reverse lookup model → provider
        self.model_to_provider = {}
        for provider, cfg in self.config["providers"].items():
            for m in cfg.get("models", []):
                self.model_to_provider[m] = provider

        # Init clients (only if API key exists in config)
        self.openai_client = OpenAI(api_key=self.get_api_key("openai")) if self.get_api_key("openai") else None
        self.ollama_client = ollama.Client()
        self.together_client = Together(api_key=self.get_api_key("together")) if self.get_api_key("together") else None
        self.gemini_client = genai.Client(api_key=self.get_api_key("gemini")) if self.get_api_key("gemini") else None

    def get_api_key(self, provider):
        return self.config["providers"].get(provider, {}).get("api_key")

    def get_url(self, provider):
        return self.config["providers"].get(provider, {}).get("url")

    def query(self, prompt, model=None):
        """Query by model name. Falls back to default model."""
        model = model or self.default_model
        if not model:
            raise ValueError("No model specified and no default model set in config")

        provider = self.model_to_provider.get(model)
        if not provider:
            raise ValueError(f"Model '{model}' not found in config")

        if provider == "openai":
            # ✅ OpenAI official SDK
            resp = self.openai_client.chat.completions.create(
                model=model,
                messages=[{"role": "user", "content": prompt}],
                temperature=self.default_temp,
                max_tokens=self.default_max_tokens,
            )
            return resp.choices[0].message.content

        elif provider == "ollama":
            # ✅ Ollama Python client
            resp = self.ollama_client.chat(model=model, messages=[{"role": "user", "content": prompt}])
            return resp["message"]["content"]

        elif provider == "together":
            # ✅ Together official SDK
            resp = self.together_client.chat.completions.create(
                model=model,
                messages=[{"role": "user", "content": prompt}],
            )
            return resp.choices[0].message.content

        elif provider == "gemini":
            # ✅ Gemini official SDK
            resp = self.gemini_client.models.generate_content(
                model=model,
                contents=prompt
            )
            return resp.text

        elif provider == "openrouter":
            # ✅ OpenRouter requires headers + JSON body
            api_key = self.get_api_key("openrouter")
            url = self.get_url("openrouter") or "https://openrouter.ai/api/v1/chat/completions"

            headers = {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                # Optional extra headers
                "HTTP-Referer": self.config["providers"]["openrouter"].get("referer", "http://localhost"),
                "X-Title": self.config["providers"]["openrouter"].get("title", "MyApp"),
            }

            payload = {
                "model": model,
                "messages": [
                    {"role": "user", "content": [{"type": "text", "text": prompt}]}
                ],
            }

            resp = requests.post(url, headers=headers, data=json.dumps(payload))
            data = resp.json()
            return data["choices"][0]["message"]["content"]
        
        elif provider == "perplexity":
            api_key = self.get_api_key("perplexity")
            url = self.get_url("perplexity") or "https://api.perplexity.ai/chat/completions"

            headers = {
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json"
            }

            payload = {
                "model": model,
                "messages": [
                    {"role": "user", "content": prompt}
                ]
            }

            resp = requests.post(url, headers=headers, json=payload)
            data = resp.json()

            # Sometimes Perplexity returns choices like OpenAI
            if "choices" in data:
                return data["choices"][0]["message"]["content"]
            return data

        else:
            raise ValueError(f"Unsupported provider '{provider}'")
    
    def list_available_llms(self):
        """Return all models grouped by provider + default"""
        available = {}
        for provider, cfg in self.config["providers"].items():
            available[provider] = cfg.get("models", [])
        return {
            "available_models": available,
            "default_model": self.default_model
        }


# Singleton
llm_manager = LLMManager()
