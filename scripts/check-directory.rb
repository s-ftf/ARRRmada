# Run with Ruby from a checkout or use --built after a Jekyll build.
require "cgi"
require "date"
require "json"
require "uri"
require "yaml"

Dir.chdir(File.expand_path("..", __dir__))

def check(condition, message)
  abort "#{@file}: #{message}" unless condition
end

def text?(value)
  value.is_a?(String) && !value.strip.empty?
end

def numeric_ids?(values)
  values.is_a?(Array) && values.uniq == values && values.all? { |id| id.is_a?(Integer) && id.positive? }
end

def read_labels(path)
  @file = path
  rows = YAML.safe_load_file(path)
  check(rows.is_a?(Array) && !rows.empty?, "expected a nonempty list")
  names = rows.map do |row|
    check(row.is_a?(Hash) && text?(row["name"]), "each entry needs a name")
    check(numeric_ids?(row.fetch("legacy_ids", [])), "#{row['name']} needs distinct positive integers for legacy_ids")
    row["name"].strip.downcase
  end
  check(names.uniq == names, "names must be unique")
  rows
end

def check_metadata(cards, merchants, image)
  require "rexml/document"
  @file = "_site#{image.fetch('path')}"
  dimensions = File.binread(@file, 8, 16).unpack("NN")
  check(dimensions == image.values_at("width", "height"), "check the social image dimensions in _config.yml")

  urls = []
  directory_images = []
  Dir["_site/*.html"].each do |path|
    @file = path
    html = File.read(path)
    meta = html.scan(/<meta (?:name|property)="([^"]+)" content="([^"]*)">/).to_h
    meta.transform_values! { |value| CGI.unescapeHTML(value) }
    check(text?(meta["description"]) && meta["description"] == meta["og:description"] &&
          meta["description"] == meta["twitter:description"], "check the page and sharing descriptions")
    check(meta["og:image"]&.end_with?(image["path"]) && meta["twitter:image"] == meta["og:image"] &&
          meta["og:image:alt"] == image["alt"] && meta["twitter:image:alt"] == image["alt"], "check the sharing image")
    check(meta["robots"] == "noindex", "exclude the error page from search") if path == "_site/404.html"
    next if meta["robots"] == "noindex"

    url = CGI.unescapeHTML(html[/<link rel="canonical" href="([^"]+)">/, 1].to_s)
    check(url == meta["og:url"] && url.match?(%r{\Ahttps?://[^?#]+\z}), "check the canonical URL")
    urls << url
    data = html[/<script type="application\/ld\+json">(.*?)<\/script>/m, 1]
    check(text?(data) && !data.include?("<"), "missing or unsafe JSON-LD")
    graph = JSON.parse(data).fetch("@graph")
    page = graph.find { |node| node["@id"] == "#{url}#webpage" }
    check(page && page["url"] == url && page["description"] == meta["description"] &&
          page.dig("image", "@id") == meta["og:image"], "check the page JSON-LD")
    next unless path == "_site/index.html"

    directory_images << meta["og:image"]
    list = page.fetch("mainEntity")
    items = list.fetch("itemListElement")
    check(list["numberOfItems"] == cards.size && items.size == cards.size, "check the structured merchant count")
    cards.each_with_index do |id, index|
      entry = items[index]
      item = entry.fetch("item")
      record = merchants.fetch(id)
      directory_images << item.fetch("image")
      check(entry["position"] == index + 1 && entry["url"] == "#{url}##{id}" && item["@id"] == entry["url"] &&
            item["name"] == record["name"] && item["url"] == record["url"] &&
            URI::DEFAULT_PARSER.unescape(item["image"]) == "#{url}assets/img/merchants/#{record['image']}" &&
            item["description"] == record["description"].strip &&
            item.dig("acceptedPaymentMethod", "description") == record["payment"]&.strip, "check JSON-LD for #{id}")
    end
  end

  @file = "_site/sitemap.xml"
  sitemap = REXML::Document.new(File.read(@file))
  locations = sitemap.root.elements.to_a("url/loc").map(&:text)
  check(locations.sort == urls.uniq.sort && urls.uniq == urls, "list each canonical page exactly once in the sitemap")
  images = sitemap.root.elements.to_a("url/image:image/image:loc").map(&:text)
  check(images.size == [directory_images.size, 1000].min && (images - directory_images).empty?,
        "check directory images in the sitemap")
end

categories = read_labels("_data/categories.yml")
category_ids = categories.map do |category|
  slug = category["id"]
  check(slug.is_a?(String) && slug.match?(/\A[a-z][a-z0-9]*(?:-[a-z0-9]+)*\z/),
        "expected a lowercase category slug for #{category['name']}")
  check(text?(category["hint"]), "missing hint for #{slug}")
  slug
end
check(category_ids.uniq == category_ids, "category IDs must be unique")

tags = read_labels("_data/tags.yml")
ids = tags.map { |tag| tag["id"] }
check(numeric_ids?(ids), "expected unique positive tag IDs")
tags.each do |tag|
  name = tag["name"]
  check(!name.include?(","), "tag names cannot contain commas")
  check(category_ids.include?(tag["category"]), "unknown category for #{name}")
  aliases = tag.fetch("aliases", [])
  check(aliases.is_a?(Array) && aliases.all? { |label| text?(label) }, "expected a list of aliases for #{name}")
  check([true, false].include?(tag.fetch("general", false)), "general must be a boolean for #{name}")
end
category_ids.each do |slug|
  fallbacks = tags.count { |tag| tag["category"] == slug && tag["general"] }
  check(fallbacks == 1, "expected one General subsection for #{slug}")
end

# Each old numeric link must resolve to one active tag or one category.
@file = "_data/categories.yml and _data/tags.yml"
legacy_ids = (categories + tags).flat_map { |row| row.fetch("legacy_ids", []) }
check(legacy_ids.uniq == legacy_ids && (legacy_ids & ids).empty?, "retired IDs must be unique and cannot be active tag IDs")

merchant_limits = {"name" => 35, "description" => 320, "url" => 500, "payment" => 160}
merchants = {}
urls = {}
Dir["_data/merchants/*"].sort.each do |path|
  @file = path
  filename = File.basename(path)
  check(filename.match?(/\A[a-zA-Z0-9]{8}\.json\z/), "expected an eight-character merchant ID and .json")
  record = JSON.parse(File.read(path))
  fields = %w[id name description image url tags legacy_tags payment submitted_on]
  check((record.keys - fields).empty?, "unexpected merchant fields: #{(record.keys - fields).join(', ')}")
  id = record.fetch("id")
  check(filename == "#{id}.json", "the merchant ID must match the filename")
  merchant_limits.each do |key, limit|
    next if key == "payment" && !record.key?(key) # Legacy listings predate payment instructions.
    text = record[key]
    check(text.is_a?(String) && (1..limit).cover?(text.strip.length), "expected #{key} with 1–#{limit} characters")
  end
  if record.key?("submitted_on")
    date = Date.iso8601(record["submitted_on"])
    check(record["submitted_on"] == date.iso8601 && date <= Time.now.utc.to_date,
          "submitted_on must be the original submission date in UTC (YYYY-MM-DD)")
  end

  url = URI.parse(record["url"])
  check(url.is_a?(URI::HTTP) && url.host && !url.userinfo, "expected an HTTP(S) URL without credentials")
  key = url.normalize.to_s
  check(!urls.key?(key), "duplicate URL also used by #{urls[key]}")
  urls[key] = id

  selected = record["tags"]
  check(selected.is_a?(Array) && selected.size == 1, "choose exactly one subcategory")
  missing = selected - ids
  check(missing.empty?, "unknown tag IDs #{missing.inspect}")
  # Historical assignments can include IDs that never had a label.
  check(numeric_ids?(record.fetch("legacy_tags", [])), "legacy_tags must be a list of distinct positive integers")

  image = record.fetch("image")
  check(image.match?(/\A[\p{L}0-9 _-]+\.webp\z/), "expected a WebP filename")
  file = File.join("assets/img/merchants", image)
  check(File.file?(file) && !File.symlink?(file), "missing merchant image #{image}")
  header = File.binread(file, 12)
  check(header.start_with?("RIFF") && header[8, 4] == "WEBP", "expected WebP data in #{image}")
  merchants[id] = record
rescue JSON::ParserError, KeyError, URI::InvalidURIError, Date::Error, TypeError => error
  abort "#{path}: #{error.message}"
end

@file = "_data/browse.yml"
display = YAML.safe_load_file(@file)
check(!merchants.empty?, "merchant directory is empty")
covers = display.fetch("cover")
check(covers.uniq == covers && (covers - merchants.keys).empty?, "check the IDs in cover")

@file = "_data/buttons.yml"
groups = YAML.safe_load_file(@file)
check(groups.map { |group| group["title"] } == %w[Payments Donations], "keep the Payments and Donations groups")
button_files = Dir["button/*.svg"].map { |path| File.basename(path) }
designs = groups.flat_map do |group|
  labels = group.fetch("designs")
  check(labels.is_a?(Hash) && labels.values.all? { |name| text?(name) }, "each button needs a name")
  check(labels.values.map { |name| name.strip.downcase }.uniq.size == labels.size, "duplicate design name")
  labels.keys.each do |file|
    check(file.match?(/\A[\w-]+\.svg\z/) && button_files.include?(file), "missing or invalid button SVG #{file}")
    check(file.start_with?("donate-") == (group["title"] == "Donations"), "check the group for #{file}")
  end
end
check(!designs.empty?, "keep at least one button in the generator")

if ARGV.include?("--built")
  @file = "_site"
  entries = JSON.parse(File.read("_site/merchants.json"))
  by_id = entries.to_h { |entry| [entry.fetch("id"), entry] }
  check(entries.size == merchants.size && by_id == merchants, "merchant export mismatch")
  check(JSON.parse(File.read("_site/tags.json")) == tags, "tag export mismatch")
  check(JSON.parse(File.read("_site/categories.json")) == categories, "category export mismatch")
  snapshot = JSON.parse(File.read("_site/maintenance.json"))
  check(snapshot["revision"].match?(/\A(local|[a-f0-9]{40})\z/) && snapshot["merchants"] == entries &&
        snapshot["categories"] == categories && snapshot["tags"] == tags && snapshot["cover"] == covers &&
        snapshot["buttons"] == groups && snapshot["buttonFiles"] == button_files.sort,
        "maintenance snapshot mismatch")
  generator = File.read("_site/donation_buttons.html")
  check(generator.scan(/name="design" value="([^"]+)"/).flatten == designs &&
        generator.scan(/name="design" value="[^"]+"\s+checked/).length == 1, "check gallery order and default button")
  maintenance = File.read("_site/maintenance.html")
  actions = %w[add-category edit-category remove-category add-tag edit-tag remove-tag edit-merchant remove-merchant
               add-button remove-button]
  check(maintenance.scan(/data-action="([^"]+)"/).flatten == actions, "check the maintenance action list")
  page = File.read("_site/index.html")
  buttons = page.scan(/<button type="button" class="category" data-category="([^"]+)"/).flatten
  check(buttons == category_ids, "show the directory sections in the configured order")
  editor = File.read("_site/listing_tool.html")
  merchant_limits.each do |key, limit|
    field = editor[/<(?:input|textarea)\b[^>]*id="listing-#{key}"[^>]*>/]
    check(field&.include?(%Q(maxlength="#{limit}")), "check the #{key} limit on the listing form")
  end
  check(!File.exist?("_site/worker"), "exclude the Worker from the public site")
  config = YAML.safe_load_file("_config.yml")
  if config["submission_url"].to_s != ""
    check(text?(config["turnstile_site_key"]), "missing public Turnstile key")
    [editor, maintenance].each do |form|
      check(form.include?(%Q(data-endpoint="#{config['submission_url']}")) &&
            form.include?(%Q(data-sitekey="#{config['turnstile_site_key']}")) &&
            form.include?('id="verification"'), "check submission settings and Turnstile on both forms")
    end
  end
  section_options = editor[/<select class="section-select".*?<\/select>/m]
  tag_options = editor[/<template id="tag-list".*?<\/template>/m]
  check(section_options && section_options.scan(/<option value="([^"]+)"/).flatten == category_ids,
        "show the same sections in the merchant form")
  check(tag_options && tag_options.scan(/value="(\d+)" data-section="([^"]+)"/) ==
        tags.map { |tag| [tag["id"].to_s, tag["category"]] }, "check merchant form subsections")
  guide = File.read("_site/listing_review.html")
  prompt = CGI.unescapeHTML(guide[/<textarea id="review-prompt"[^>]*>(.*?)<\/textarea>/m, 1].to_s)
  categories.each do |category|
    options = tags.select { |tag| tag["category"] == category["id"] }
    names = options.map { |tag| "#{tag['id']} #{tag['name']}" }.join(", ")
    check(prompt.include?("#{category['name']} — #{names}"), "check review prompt tags for #{category['id']}")
  end
  panel = page[/<div id="section-tags".*?<\/div>/m]
  check(panel && panel.scan(/data-tag="(\d+)"/).flatten.map(&:to_i).sort == ids.sort, "show each tag once in the index")
  cards = page.scan(/<article class="merchant" id="([^"]+)"/).flatten
  check(cards.sort == merchants.keys.sort, "render each merchant exactly once")
  page.scan(/<article class="merchant" id="([^"]+)"(.*?)<\/article>/m) do |id, card|
    tag = tags.find { |item| item["id"] == merchants.fetch(id)["tags"].first }
    check(card.scan(/data-category="([^"]+)"/).flatten == [tag["category"]] &&
          card.scan(/data-tag="(\d+)"/).flatten == [tag["id"].to_s], "check category and subcategory for #{id}")
  end
  [editor, guide].each do |html|
    check(%w[preview-mode main-preview full-preview gallery-image sample-image].all? { |id| html.include?(%Q(id="#{id}")) },
          "include the preview slider and both listing views on the submission and review pages")
  end
  check(editor.include?('id="sample-visit"') && !guide.include?('id="sample-visit"'),
        "keep the Visit merchant link out of the review preview")
  dates = page.scan(/<article class="merchant" id="([^"]+)"[^>]* data-submitted="([^"]*)"/).to_h
  check(dates == merchants.transform_values { |m| m["submitted_on"] }.compact,
        "show only known submission dates on merchant cards")

  @file = "_site/transfer.html"
  transfer = File.read(@file)
  setup_prompt = CGI.unescapeHTML(transfer[/<textarea id="setup-prompt"[^>]*>(.*?)<\/textarea>/m, 1].to_s)
  # Deployment credentials and runtime secrets belong to different accounts.
  # Compare the two tables separately so moving a value to the wrong one fails CI.
  workflow = File.read(".github/workflows/deploy-worker.yml")
  deployment = workflow.scan(/secrets\.([A-Z_0-9]+)/).flatten.uniq.sort
  worker = Dir["worker/*.mjs"].map { |path| File.read(path) }.join("\n")
  bindings = worker.scan(/\benv\.([A-Z_0-9]+)/).flatten.uniq
  runtime = (bindings - %w[SITE_URL REPOSITORY BASE_BRANCH SUBMISSIONS]).sort
  tables = transfer.scan(/<dl class="decisions secret-list">(.*?)<\/dl>/m).flatten.map do |table|
    table.scan(/<dt><code>([A-Z_0-9]+)<\/code><\/dt>/).flatten.sort
  end
  check(tables == [deployment, runtime], "sync the GitHub Actions and Worker secret tables with the code")
  (deployment + runtime).each do |key|
    check(setup_prompt.include?(key), "missing #{key} in the transfer setup prompt")
  end
  check(setup_prompt.include?("/.github/workflows/deploy-worker.yml"), "link the deployment workflow in the setup prompt")
  check_metadata(cards, merchants, config.fetch("social_image"))
end
puts "Checked #{merchants.size} merchants, their images, #{tags.size} tags and #{categories.size} categories."
