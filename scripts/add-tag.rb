# Used by the Add tag workflow. The only output on success is the chosen ID.
require "json"
require "yaml"

def label(value)
  raise ArgumentError, "Use one line per name, without control characters" if value.match?(/[[:cntrl:]\p{Bidi_Control}\u2028\u2029]/)
  text = value.strip.gsub(/ +/, " ")
  raise ArgumentError, "Use 1–60 characters and no commas per name" unless (1..60).cover?(text.size) && !text.include?(",")
  text
end

def add_tag(source, categories, section, name, aliases)
  tags = YAML.safe_load(source)
  raise ArgumentError, "Unknown section" unless categories.any? { |row| row["id"] == section }
  name = label(name)
  if name.casecmp?("general") || tags.any? { |tag| tag["name"].casecmp?(name) }
    raise ArgumentError, "That subsection already exists"
  end
  aliases = aliases.split(",", -1).map { |value| label(value) }.uniq(&:downcase)
  aliases.reject! { |value| value.casecmp?(name) }
  raise ArgumentError, "Use up to ten search terms" if aliases.size > 10
  retired = (tags + categories).flat_map { |row| row.fetch("legacy_ids", []) }
  id = (tags.map { |tag| tag.fetch("id") } + retired).max + 1
  tag = {"id" => id, "name" => name, "category" => section}
  tag["aliases"] = aliases unless aliases.empty?

  # Keep comments, grouping and formatting. JSON quotes are valid YAML strings.
  index = tags.index { |row| row["category"] == section && row["general"] }
  raise ArgumentError, "Section needs a General subsection" unless index
  anchor = /^- id: #{tags[index].fetch("id")}$/
  entry = "- id: #{id}\n  name: #{name.to_json}\n  category: #{section}\n"
  entry << "  aliases: #{aliases.to_json}\n" unless aliases.empty?
  updated = source.sub(anchor) { |line| entry + line }
  raise ArgumentError, "Unexpected tag file format" unless YAML.safe_load(updated) == tags.insert(index, tag)
  [updated, id]
end

if $PROGRAM_NAME == __FILE__
  Dir.chdir(File.expand_path("..", __dir__))
  path = "_data/tags.yml"
  begin
    updated, id = add_tag(File.read(path), YAML.safe_load_file("_data/categories.yml"),
                          ENV.fetch("SECTION"), ENV.fetch("TAG_NAME"), ENV.fetch("ALIASES", ""))
  rescue ArgumentError => error
    abort error.message
  end
  File.write(path, updated)
  puts id
end
