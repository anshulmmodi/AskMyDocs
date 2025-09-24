from llm_manager import llm_manager

# # Default model (from config)
# print(llm_manager.query("Hello from default model"))

# Explicit model
print(llm_manager.query("List 5 AI use cases", model="openai/gpt-oss-20b:free"))
